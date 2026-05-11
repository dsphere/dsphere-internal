
import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import { Quote, Customer, MemberSimpleDirectoryMember } from '../../types';
import { api } from '../../services/api';
import { useLanguage } from '../../contexts/useLanguage';
import { useNotification } from '../../contexts/useNotification';
import { useAuth } from '../../contexts/useAuth';
import { hasApiPermission } from '../../utils/accessControl';
import { Plus, FileText, Download, Trash2, Loader2, Copy, Building2, Server, Cloud, Database, Filter, CheckCircle2 } from 'lucide-react';

import StandardCardList, { STANDARD_CARD_LIST_STYLES } from '../uicontrols/StandardCardList';
import ConfirmDialog from '../uicontrols/ConfirmDialog';
import QuoteDrawer from './QuoteDrawer';
import { formatCurrency } from '../../utils/formatters';
import CustomerHoverPopup from '../customer/CustomerHoverPopup';
import { reportUsage } from '../../utils/reportUsage';
import UserNameAvatar from '../uicontrols/UserNameAvatar';

const QuoteList: React.FC = () => {
    const { quoteId } = useParams<{ quoteId: string }>();
    const navigate = useNavigate();
    const location = useLocation();
    const { t } = useLanguage();
    const { showNotification, showApiError } = useNotification();
    const { user } = useAuth();
    const [quotes, setQuotes] = useState<Quote[]>([]);
    const [customers, setCustomers] = useState<Customer[]>([]);
    const [memberMap, setMemberMap] = useState<Record<string, MemberSimpleDirectoryMember>>({});
    const [loading, setLoading] = useState(true);
    const [searchTerm, setSearchTerm] = useState('');
    const [companyFilter, setCompanyFilter] = useState<string[]>([]);
    const [showCompanyFilter, setShowCompanyFilter] = useState(false);

    // Download state to show spinner
    const [downloadingId, setDownloadingId] = useState<string | null>(null);

    // Drawer State
    const [isDrawerOpen, setIsDrawerOpen] = useState(false);
    const [editingQuote, setEditingQuote] = useState<Quote | null>(null);

    // Dialog State
    const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
    const [quoteToDelete, setQuoteToDelete] = useState<string | null>(null);

    // Hover Popup State
    const [hoveredCustomer, setHoveredCustomer] = useState<Customer | null>(null);
    const [popupPosition, setPopupPosition] = useState<{ x: number, y: number } | null>(null);
    const hoverTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    const handleMouseEnter = (e: React.MouseEvent, quote: Quote) => {
        const customer = customers.find(c => c.id === quote.customerId);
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
        if (!showCompanyFilter) return;
        const handleClickOutside = (event: MouseEvent) => {
            const target = event.target as HTMLElement;
            if (!target.closest('.filter-dropdown') && !target.closest('.filter-button')) {
                setShowCompanyFilter(false);
            }
        };
        const timeoutId = setTimeout(() => {
            document.addEventListener('mousedown', handleClickOutside);
        }, 10);
        return () => {
            clearTimeout(timeoutId);
            document.removeEventListener('mousedown', handleClickOutside);
        };
    }, [showCompanyFilter]);


    useEffect(() => {
        let mounted = true;
        loadData(mounted);
        return () => { mounted = false; };
    }, []);

    // Handle deep linking and URL synchronization
    useEffect(() => {
        if (loading) return;
        if (quoteId) {
            if (quoteId === 'new') {
                // Handle "new" route
                if (!isDrawerOpen) {
                    const prefillState = location.state as Partial<Quote> | undefined;
                    setEditingQuote((prefillState as Quote) || null); // null means empty form for new
                    setIsDrawerOpen(true);
                }
            } else {
                // Handle existing quote ID
                const quote = quotes.find(q => q.id === quoteId);
                if (quote) {
                    setEditingQuote(quote);
                    setIsDrawerOpen(true);
                } else {
                    console.warn(`Quote ${quoteId} not found`);
                    // Optional: navigate('/sales/quotes');
                }
            }
            return;
        }
        // No ID -> Close drawer
        setIsDrawerOpen(false);
        setEditingQuote(null);
    }, [quoteId, quotes, loading, location.state, isDrawerOpen]);

    const loadData = async (mounted: boolean = true) => {
        try {
            setLoading(true);
            const [fetchedQuotes, fetchedCustomers, members] = await Promise.all([
                api.getQuotes(),
                api.getCustomers(),
                api.getMemberSimpleDirectory().catch(() => [])
            ]);
            if (mounted) {
                setQuotes(fetchedQuotes);
                setCustomers(fetchedCustomers);
                const map: Record<string, MemberSimpleDirectoryMember> = {};
                members.forEach((m: MemberSimpleDirectoryMember) => { map[m.name] = m; });
                setMemberMap(map);
            }
        } catch (err) {
            if (mounted) {
                console.error('Failed to load quote data', err);
                showApiError(err, t('customer.log.loadQuotesFailed') || 'Failed to load quotes');
            }
        } finally {
            if (mounted) {
                setLoading(false);
            }
        }
    };

    const handleAddNew = () => {
        setEditingQuote(null);
        setIsDrawerOpen(true);
        navigate('new');
    };

    const handleEdit = (quote: Quote) => {
        setEditingQuote(quote);
        setIsDrawerOpen(true);
        navigate(quote.id);
    };

    const handleDeleteClick = (e: React.MouseEvent, id: string) => {
        e.stopPropagation();
        setQuoteToDelete(id);
        setShowDeleteConfirm(true);
    };

    const handleDownloadPdf = async (e: React.MouseEvent, id: string) => {
        e.stopPropagation();
        setDownloadingId(id);
        try {
            await api.downloadQuotePdf(id);
            showNotification(t('quote.notify.pdfDownloaded'), 'success');
        } catch (e) {
            console.error(e);
            showNotification(t('quote.notify.pdfFailed'), 'error');
        } finally {
            setDownloadingId(null);
        }
    };

    const confirmDelete = async () => {
        if (!quoteToDelete) return;
        try {
            await api.deleteQuote(quoteToDelete);
            setQuotes(prev => prev.filter(q => q.id !== quoteToDelete));
            navigate('/sales/quotes');
            setShowDeleteConfirm(false);
            setQuoteToDelete(null);
            showNotification(t('quote.notify.deleted'), 'success');
        } catch (e: any) {
            console.error(e);
            const errorMessage = e.response?.data?.error || 'Failed to delete quote';
            showNotification(errorMessage, 'error');
        }
    };

    const handleSave = async (quoteData: Partial<Quote>) => {
        try {
            if (quoteData.id) {
                const updated = await api.updateQuote(quoteData as Quote);
                setQuotes(prev => prev.map(q => q.id === updated.id ? updated : q));
                reportUsage('SALES', 'edit');
                showNotification(t('quote.notify.updated'), 'success');
            } else {
                const created = await api.createQuote(quoteData as Quote);
                setQuotes(prev => [created, ...prev]);
                reportUsage('SALES', 'create');
                showNotification(t('quote.notify.created'), 'success');
            }
            navigate('/sales/quotes');
        } catch (e) {
            console.error(e);
            showNotification(t('quote.notify.saveFailed'), 'error');
        }
    };

    const handleDrawerDelete = async (id: string) => {
        try {
            await api.deleteQuote(id);
            setQuotes(prev => prev.filter(q => q.id !== id));
            navigate('/sales/quotes');
            showNotification(t('quote.notify.deleted'), 'success');
        } catch (e: any) {
            console.error(e);
            const errorMessage = e.response?.data?.error || 'Failed to delete quote';
            showNotification(errorMessage, 'error');
        }
    };

    const handleCopy = (e: React.MouseEvent, quote: Quote) => {
        e.stopPropagation();
        const newQuote = {
            ...quote,
            id: undefined, // Create new
            quoteNumber: `Q-${new Date().getFullYear()}${Math.floor(1000 + Math.random() * 9000)}`,
            status: 'Draft',
            issueDate: new Date().toISOString().split('T')[0],
            title: `${quote.title} ${t('quote.settings.copySuffix')}`,
            createdAt: undefined,
            updatedAt: undefined
        };
        navigate('new', { state: newQuote });
    };

    const isAdmin = hasApiPermission(user, 'SETTINGS', 'READ');
    const currentUserName = String(user?.name || '').trim();

    const aclQuotes = useMemo(() => {
        if (isAdmin) return quotes;
        return quotes.filter((q) => q.createdBy === currentUserName);
    }, [isAdmin, quotes, currentUserName]);

    const aclCustomers = customers;

    const companyFilterOptions = useMemo(() => {
        const map = new Map<string, string>();
        aclQuotes.forEach((q) => {
            const label = q.customerShortName || q.customerName || aclCustomers.find(c => c.id === q.customerId)?.shortName || q.customerId;
            map.set(q.customerId, label);
        });
        return Array.from(map.entries())
            .map(([id, label]) => ({ id, label }))
            .sort((a, b) => a.label.localeCompare(b.label));
    }, [aclQuotes, aclCustomers]);

    const filteredQuotes = useMemo(() => aclQuotes.filter(q => {
        const matchesSearch =
            q.quoteNumber.toLowerCase().includes(searchTerm.toLowerCase()) ||
            (q.customerName || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
            (q.customerShortName || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
            q.title.toLowerCase().includes(searchTerm.toLowerCase());
        const matchesCompany = companyFilter.length === 0 || companyFilter.includes(q.customerId);
        return matchesSearch && matchesCompany;
    }), [aclQuotes, searchTerm, companyFilter]);

    const getDeploymentIcon = (type?: string) => {
        if (type === 'On-Premises') return <Server size={12} className="text-gray-500" />;
        if (type === 'Semi-SaaS') return <Database size={12} className="text-purple-500" />;
        return <Cloud size={12} className="text-blue-500" />;
    };

    const getStatusColor = (status: string) => {
        switch (status) {
            case 'Sent': return 'bg-blue-100 text-blue-700';
            case 'Accepted':
            case 'Approved': return 'bg-green-100 text-green-700';
            case 'Review': return 'bg-yellow-100 text-yellow-700';
            case 'Rejected': return 'bg-red-100 text-red-700';
            default: return 'bg-gray-100 text-gray-700';
        }
    };

    const getPayModeStyle = (mode?: string) => {
        if (mode === 'Annual') return 'bg-purple-100 text-purple-700';
        if (mode === 'OneTime') return 'bg-orange-100 text-orange-700';
        if (mode === 'Installment') return 'bg-teal-100 text-teal-700';
        return 'bg-gray-100 text-gray-700';
    };

    return (
        <>
            <StandardCardList
                title={t('sidebar.quotes')}
                titleIcon={<FileText size={22} className="text-indigo-600" />}
                searchPlaceholder={t('quote.list.searchPlaceholder')}
                searchValue={searchTerm}
                onSearchChange={setSearchTerm}
                onSearchClear={() => setSearchTerm('')}
                headerActions={
                    <button
                        onClick={handleAddNew}
                        className={STANDARD_CARD_LIST_STYLES.headerActionButtonPrimary}
                    >
                        <Plus size={18} /> <span className="hidden sm:inline">{t('quote.button.create')}</span>
                    </button>
                }
            >
                <div className={STANDARD_CARD_LIST_STYLES.listWrapper}>
                    <table className={STANDARD_CARD_LIST_STYLES.listTable}>
                        <thead>
                            <tr className={STANDARD_CARD_LIST_STYLES.listHeadRow}>
                                <th className={`${STANDARD_CARD_LIST_STYLES.listHeadCell} w-[312px]`}>{t('quote.form.title')} / {t('table.quoteNumber')}</th>
                                <th className={`${STANDARD_CARD_LIST_STYLES.listHeadCell} w-[312px] relative whitespace-nowrap overflow-visible`}>
                                    <div className="flex items-center gap-1">
                                        <span>{t('table.company')} / {t('table.project')}</span>
                                        <button
                                            type="button"
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                setShowCompanyFilter(!showCompanyFilter);
                                            }}
                                            className={`${STANDARD_CARD_LIST_STYLES.filterButton} ${companyFilter.length > 0 ? 'text-blue-600' : ''}`}
                                            title="Filter by company"
                                        >
                                            <Filter size={14} />
                                        </button>
                                    </div>
                                    {showCompanyFilter && (
                                        <div className={STANDARD_CARD_LIST_STYLES.filterDropdown + ' min-w-[220px] max-h-[300px] overflow-y-auto'}>
                                            <div className="py-1 flex flex-col">
                                                <button
                                                    type="button"
                                                    onClick={() => setCompanyFilter([])}
                                                    className={`w-full text-left px-4 py-2 text-sm hover:bg-gray-100 ${companyFilter.length === 0 ? 'bg-blue-50 text-blue-600 font-medium' : 'text-gray-700'}`}
                                                >
                                                    {t('common.all')}
                                                </button>
                                                {companyFilterOptions.map((option) => {
                                                    const selected = companyFilter.includes(option.id);
                                                    return (
                                                        <button
                                                            type="button"
                                                            key={option.id}
                                                            onClick={() => {
                                                                const next = selected
                                                                    ? companyFilter.filter((x) => x !== option.id)
                                                                    : [...companyFilter, option.id];
                                                                setCompanyFilter(next);
                                                            }}
                                                            className={`w-full text-left px-4 py-2 text-sm hover:bg-gray-100 flex items-center justify-between ${selected ? 'bg-blue-50 text-blue-600 font-medium' : 'text-gray-700'}`}
                                                        >
                                                            <span className="truncate pr-2">{option.label}</span>
                                                            {selected && <CheckCircle2 size={12} />}
                                                        </button>
                                                    );
                                                })}
                                            </div>
                                        </div>
                                    )}
                                </th>
                                <th className={STANDARD_CARD_LIST_STYLES.listHeadCell}>{t('table.payMode')}</th>
                                <th className={`${STANDARD_CARD_LIST_STYLES.listHeadCell} whitespace-nowrap`}>{t('table.creator')}</th>
                                <th className={STANDARD_CARD_LIST_STYLES.listHeadCell}>{t('quote.form.userCount')}</th>
                                <th className={STANDARD_CARD_LIST_STYLES.listHeadCell}>{t('order.form.features')}</th>
                                <th className={`${STANDARD_CARD_LIST_STYLES.listHeadCell} text-right`}>{t('table.totalPrice')}</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100">
                            {filteredQuotes.map(quote => {
                                const customer = aclCustomers.find(c => c.id === quote.customerId);
                                return (
                                    <tr
                                        key={quote.id}
                                        onClick={() => handleEdit(quote)}
                                        className={STANDARD_CARD_LIST_STYLES.listRow}
                                    >
                                        <td className={`${STANDARD_CARD_LIST_STYLES.listCell} max-w-[312px]`}>
                                            <div className="text-sm font-semibold text-gray-900 truncate" title={quote.title || quote.quoteNumber}>
                                                {quote.title || quote.quoteNumber}
                                            </div>
                                            <div className="flex items-center gap-2 mt-1">
                                                <span className="font-mono text-xs text-gray-600 font-medium">
                                                    {quote.quoteNumber}
                                                </span>
                                                <span className={`px-2 py-0.5 rounded text-[10px] font-medium ${getStatusColor(quote.status)}`}>
                                                    {quote.status}
                                                </span>
                                            </div>
                                            <div className="flex items-center gap-2 mt-1">
                                                <div className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-gray-50 text-[10px] text-gray-600 border border-gray-100 w-fit" title="Deployment Type">
                                                    {getDeploymentIcon(quote.deploymentType)}
                                                    <span>{quote.deploymentType}</span>
                                                </div>
                                                <span className="text-gray-300">|</span>
                                                <div className="text-xs text-gray-500">
                                                    {quote.issueDate}
                                                </div>
                                            </div>
                                            {quote.description && (
                                                <div className="text-xs text-gray-400 mt-1 w-full truncate" title={quote.description}>
                                                    {quote.description}
                                                </div>
                                            )}
                                        </td>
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
                                                        onMouseEnter={(e) => handleMouseEnter(e, quote)}
                                                        onMouseLeave={handleMouseLeave}
                                                    >
                                                        {quote.customerShortName || quote.customerName}
                                                    </div>
                                                    {quote.projectName && (
                                                        <div className="text-xs mb-1">
                                                            <span className="text-gray-500 font-normal">{t('table.project')}: </span>
                                                            <span className="text-blue-600 font-medium">{quote.projectName}</span>
                                                        </div>
                                                    )}
                                                </div>
                                            </div>
                                        </td>
                                        <td className={STANDARD_CARD_LIST_STYLES.listCell}>
                                            <span className={`px-2 py-1 rounded text-xs font-medium ${getPayModeStyle(quote.payMode)}`}>
                                                {quote.payMode ? t(`order.form.payMode.${quote.payMode.toLowerCase()}`) : '-'}
                                            </span>
                                        </td>
                                        <td className={STANDARD_CARD_LIST_STYLES.listCell}>
                                            {(() => {
                                                const member = quote.createdBy ? memberMap[quote.createdBy] : null;
                                                return (
                                                    <UserNameAvatar
                                                        name={quote.createdBy || '-'}
                                                        avatarUrl={member?.avatarUrl}
                                                        avatarSize={24}
                                                        textClassName="text-sm text-gray-700 truncate"
                                                    />
                                                );
                                            })()}
                                        </td>
                                        <td className={STANDARD_CARD_LIST_STYLES.listCell}>
                                            <div className="font-medium text-gray-800">{quote.userCount || 0}</div>
                                        </td>
                                        <td className={STANDARD_CARD_LIST_STYLES.listCell}>
                                            <div className="flex flex-wrap gap-1 max-w-[200px]">
                                                {quote.productFeatures && quote.productFeatures.length > 0 ? (
                                                    quote.productFeatures.slice(0, 3).map((feature, idx) => (
                                                        <span key={idx} className="px-1.5 py-0.5 rounded text-[10px] bg-blue-50 text-blue-600 border border-blue-100 whitespace-nowrap">
                                                            {feature}
                                                        </span>
                                                    ))
                                                ) : (
                                                    <span className="text-gray-400 text-xs">-</span>
                                                )}
                                                {quote.productFeatures && quote.productFeatures.length > 3 && (
                                                    <span className="text-xs text-gray-400 px-1">+{quote.productFeatures.length - 3}</span>
                                                )}
                                            </div>
                                        </td>
                                        <td className={`${STANDARD_CARD_LIST_STYLES.listCell} text-right font-mono text-gray-800 font-medium relative`}>
                                            <span className="group-hover:opacity-0 transition-opacity">
                                                ¥{formatCurrency(quote.totalAmount)}
                                            </span>
                                            <div className="absolute inset-y-0 right-6 flex items-center justify-end gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                                                <button
                                                    onClick={(e) => handleDownloadPdf(e, quote.id)}
                                                    className={STANDARD_CARD_LIST_STYLES.hoverActionLabelButton + ' text-gray-700 bg-gray-100 border border-gray-200 hover:bg-gray-200 shadow-sm'}
                                                    disabled={downloadingId === quote.id}
                                                >
                                                    {downloadingId === quote.id ? <Loader2 size={14} className="animate-spin text-blue-600" /> : <Download size={14} />}
                                                    PDF
                                                </button>
                                                <button
                                                    onClick={(e) => handleCopy(e, quote)}
                                                    className={STANDARD_CARD_LIST_STYLES.hoverActionLabelButton + ' text-blue-700 bg-blue-100 border border-blue-200 hover:bg-blue-200 shadow-sm'}
                                                >
                                                    <Copy size={14} />
                                                    {t('common.copy') || 'Copy'}
                                                </button>
                                                <button
                                                    onClick={(e) => handleDeleteClick(e, quote.id)}
                                                    className={STANDARD_CARD_LIST_STYLES.hoverActionLabelButton + ' text-red-700 bg-red-100 border border-red-200 hover:bg-red-200 shadow-sm'}
                                                    title="Delete"
                                                >
                                                    <Trash2 size={14} />
                                                    {t('common.delete') || 'Delete'}
                                                </button>
                                            </div>
                                        </td>
                                    </tr>
                                );
                            })}
                            {!loading && filteredQuotes.length === 0 && (
                                <tr>
                                    <td colSpan={7} className="px-6 py-12 text-center text-gray-500">
                                        {t('quote.list.noQuotes')}
                                    </td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>
            </StandardCardList>

            <QuoteDrawer
                isOpen={isDrawerOpen}
                onClose={() => navigate('/sales/quotes')}
                initialQuote={editingQuote}
                customers={aclCustomers}
                onSave={handleSave}
                onDelete={handleDrawerDelete}
            />

            <ConfirmDialog
                isOpen={showDeleteConfirm}
                title={t('dialog.confirmDelete.title')}
                message={t('dialog.confirmDelete.message')}
                onConfirm={confirmDelete}
                onCancel={() => setShowDeleteConfirm(false)}
            />

            <CustomerHoverPopup
                customer={hoveredCustomer}
                position={popupPosition}
            />
        </>
    );
};

export default QuoteList;
