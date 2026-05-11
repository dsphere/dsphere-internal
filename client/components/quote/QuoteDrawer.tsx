
import React, { useState, useEffect, useRef } from 'react';
import { Quote, QuoteItem, Customer, ProductFeature, Project, Agency } from '../../types';
import CustomerSelect from '../uicontrols/CustomerSelect';
import { Save, FileText, Trash2, ChevronDown, ChevronUp, Package, Box, Server, Users, Check, Award, FolderKanban, Handshake } from 'lucide-react';
import { useLanguage } from '../../contexts/useLanguage';
import { api } from '../../services/api';
import DatePicker from '../uicontrols/DatePicker';
import { formatCurrency, digitToChinese } from '../../utils/formatters';
import { calculateBasePrice, calculateLineItemTotal, getSteppedPriceBreakdown, TieredRule } from '../../utils/pricing';
import { useDialog } from '../../hooks/useDialog';
import ConfirmDialog from '../uicontrols/ConfirmDialog';
import StandardDrawer, { type StandardDrawerFooterAction } from '../uicontrols/StandardDrawer';
import StandardCombox from '../uicontrols/StandardCombox';

interface QuoteDrawerProps {
    isOpen: boolean;
    onClose: () => void;
    initialQuote: Quote | null;
    customers: Customer[];
    onSave: (quote: Partial<Quote>) => Promise<void>;
    onDelete: (id: string) => Promise<void>;
}

const AGENT_LEVELS = ['Diamond', 'Gold', 'Silver', 'Personal'];
const DRAWER_CARD_CLASS = 'bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4';
const DRAWER_CARD_TITLE_CLASS = 'text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2';
const DRAWER_CARD_ICON_CLASS = 'w-6 h-6 rounded bg-gray-100 text-gray-500 border border-gray-200 flex items-center justify-center shrink-0';
const READONLY_LABEL_CLASS = 'text-xs font-semibold text-gray-500 uppercase tracking-wide';
const READONLY_VALUE_CLASS = 'mt-1 text-sm text-gray-900 leading-6 whitespace-pre-wrap';

const QuoteDrawer: React.FC<QuoteDrawerProps> = ({
    isOpen,
    onClose,
    initialQuote,
    customers,
    onSave,
    onDelete
}) => {
    const { t } = useLanguage();
    const tt = (key: string, fallback: string) => {
        const translated = t(key);
        return translated && translated !== key ? translated : fallback;
    };
    const { dialogConfig, showDialog, showWarning, closeDialog } = useDialog();
    const [formData, setFormData] = useState<Partial<Quote>>({});
    const [items, setItems] = useState<QuoteItem[]>([]);
    const [isSaving, setIsSaving] = useState(false);
    const [isEditMode, setIsEditMode] = useState(false);

    const [availableFeatures, setAvailableFeatures] = useState<ProductFeature[]>([]);
    const [projects, setProjects] = useState<Project[]>([]);
    const [agencies, setAgencies] = useState<Agency[]>([]);

    const [agentRules, setAgentRules] = useState<Record<string, number>>({
        Diamond: 60, Gold: 40, Silver: 20, Personal: 10
    });
    const [tieredRules, setTieredRules] = useState<TieredRule[]>([]);
    const [oneTimeRules, setOneTimeRules] = useState({
        firstYearMultiplier: 3,
        secondYearMaintenance: 20
    });

    const [isFeatureDropdownOpen, setIsFeatureDropdownOpen] = useState(false);
    const dropdownRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (isOpen) {
            if (initialQuote) {
                setFormData(initialQuote);
                setItems(initialQuote.items || []);
                setIsEditMode(!initialQuote.id);
            } else {
                setFormData({
                    quoteNumber: crypto.randomUUID().toUpperCase(),
                    status: 'Draft',
                    issueDate: new Date().toISOString().split('T')[0],
                    validUntil: '',
                    notes: '',
                    title: '',
                    deploymentType: 'SaaS',
                    recipient: 'Customer',
                    agentLevel: 'Personal',
                    quoteType: 'Standard',
                    payMode: 'Annual',
                    unitCategory: 'User Count',
                    userCount: 0,
                    upgradeUnitPrice: 0
                });
                setItems([]);
                setIsEditMode(true);
            }
            loadData();
        }
    }, [isOpen, initialQuote]);

    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
                setIsFeatureDropdownOpen(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    useEffect(() => {
        if (availableFeatures.length === 0 || !isEditMode) return;

        const currentDeployment = formData.deploymentType || 'SaaS';
        const mandatoryFeatures = availableFeatures.filter(f =>
            !f.isOptional &&
            (!f.deploymentTypes || f.deploymentTypes.length === 0 || f.deploymentTypes.includes(currentDeployment))
        );

        setItems(prev => {
            const currentFeatureNames = new Set(prev.map(i => i.description));
            const featuresToAdd = mandatoryFeatures.filter(f => !currentFeatureNames.has(f.name));

            if (featuresToAdd.length === 0) return prev;

            const newItems = [...prev];
            featuresToAdd.forEach(feature => {
                const qty = feature.minUnitLimit || 1;
                const basePrice = calculateBasePrice(feature, formData.recipient as any, formData.agentLevel, agentRules);
                const totalAmount = calculateLineItemTotal(basePrice, qty, tieredRules);

                newItems.push({
                    id: Date.now().toString() + Math.random(),
                    description: feature.name,
                    quantity: qty,
                    unitPrice: basePrice,
                    amount: totalAmount
                });
            });
            return newItems;
        });

    }, [availableFeatures, formData.deploymentType, formData.recipient, formData.agentLevel, agentRules, tieredRules, isEditMode]);

    useEffect(() => {
        if (formData.issueDate && isEditMode) {
            const issueDate = new Date(formData.issueDate);
            const validUntilDate = new Date(issueDate);
            validUntilDate.setDate(validUntilDate.getDate() + 15);

            const validUntilString = validUntilDate.toISOString().split('T')[0];

            if (!formData.validUntil || !initialQuote) {
                setFormData(prev => ({ ...prev, validUntil: validUntilString }));
            }
        }
    }, [formData.issueDate, isEditMode, initialQuote]);

    const loadData = async () => {
        try {
            const [features, rules, projectsData, agenciesData] = await Promise.all([
                api.getProductFeatures(),
                api.getPriceRules(),
                api.getProjects(),
                api.getAgencies()
            ]);
            setAvailableFeatures(features);
            setProjects(projectsData);
            setAgencies(agenciesData);

            if (rules.agentRules) {
                setAgentRules(prev => ({ ...prev, ...rules.agentRules }));
            }

            if (rules.tieredRules && Array.isArray(rules.tieredRules)) {
                setTieredRules(rules.tieredRules);
            }

            if (rules.oneTimeRules) {
                setOneTimeRules(prev => ({ ...prev, ...rules.oneTimeRules }));
            }
        } catch (e) {
            console.error("Failed to load data", e);
        }
    };

    useEffect(() => {
        if (formData.quoteType === 'Customized') return;
        const total = items.reduce((sum, item) => sum + (item.amount || 0), 0);
        setFormData(prev => ({ ...prev, totalAmount: Number(total.toFixed(2)) }));
    }, [items, formData.quoteType]);

    const handleRecipientChange = (newRecipient: 'Customer' | 'Agent') => {
        setFormData(prev => ({ ...prev, recipient: newRecipient }));
        recalculateAll(newRecipient, formData.agentLevel);
    };

    const handleAgentLevelChange = (newLevel: string) => {
        setFormData(prev => ({ ...prev, agentLevel: newLevel as any }));
        if (formData.recipient === 'Agent') {
            recalculateAll('Agent', newLevel);
        }
    };

    const handleAgencyChange = (agencyId: string) => {
        const agency = agencies.find(a => a.id === agencyId);
        if (agency) {
            setFormData(prev => ({
                ...prev,
                agencyId: agencyId,
                agentLevel: agency.agentLevel || 'Personal'
            }));
            recalculateAll('Agent', agency.agentLevel || 'Personal');
        } else {
            setFormData(prev => ({
                ...prev,
                agencyId: '',
                agentLevel: 'Personal'
            }));
            recalculateAll('Agent', 'Personal');
        }
    };

    const handleProjectChange = (projectId: string) => {
        const selectedProject = projects.find(p => p.id === projectId);

        if (selectedProject && !initialQuote && !formData.title) {
            setFormData(prev => ({
                ...prev,
                projectId: projectId,
                title: selectedProject.name
            }));
        } else {
            setFormData(prev => ({ ...prev, projectId: projectId }));
        }
    };

    const handleUserCountChange = (count: number) => {
        setFormData(prev => ({ ...prev, userCount: count }));

        setItems(prevItems => prevItems.map(item => {
            const qty = count || 0;
            let amount = item.amount;
            if (formData.quoteType !== 'Customized') {
                amount = calculateLineItemTotal(item.unitPrice, qty, tieredRules);
            }

            return {
                ...item,
                quantity: qty,
                amount: amount
            };
        }));
    };

    const recalculateAll = (recipient: 'Customer' | 'Agent', agentLevel?: string) => {
        setItems(prevItems => prevItems.map(item => {
            const feature = availableFeatures.find(f => f.name === item.description);
            if (feature) {
                const basePrice = calculateBasePrice(feature, recipient, agentLevel, agentRules);
                const totalAmount = calculateLineItemTotal(basePrice, item.quantity, tieredRules);

                return {
                    ...item,
                    unitPrice: basePrice,
                    amount: totalAmount
                };
            }
            return item;
        }));
    };

    const handleItemChange = (id: string, field: keyof QuoteItem, value: string | number) => {
        setItems(prev => prev.map(item => {
            if (item.id === id) {
                let updated = { ...item };

                if (field === 'quantity') {
                    const qty = Number(value) || 0;
                    updated.quantity = qty;
                    if (formData.quoteType !== 'Customized') {
                        updated.amount = calculateLineItemTotal(updated.unitPrice, qty, tieredRules);
                    }
                } else if (field === 'unitPrice') {
                    const price = Number(value) || 0;
                    updated.unitPrice = price;
                    if (formData.quoteType !== 'Customized') {
                        updated.amount = calculateLineItemTotal(price, updated.quantity, tieredRules);
                    }
                } else if (field === 'amount') {
                    updated.amount = Number(value) || 0;
                } else {
                    (updated as any)[field] = value;
                }

                return updated;
            }
            return item;
        }));
    };

    const handleToggleFeature = (feature: ProductFeature) => {
        if (!feature.isOptional) return;

        const exists = items.some(item => item.description === feature.name);

        if (exists) {
            setItems(prev => prev.filter(i => i.description !== feature.name));
        } else {
            const qty = feature.minUnitLimit || 1;
            const basePrice = calculateBasePrice(feature, formData.recipient as any, formData.agentLevel, agentRules);
            const totalAmount = calculateLineItemTotal(basePrice, qty, tieredRules);

            setItems(prev => [
                ...prev,
                {
                    id: Date.now().toString() + Math.random(),
                    description: feature.name,
                    quantity: qty,
                    unitPrice: basePrice,
                    amount: totalAmount
                }
            ]);
        }
    };

    const handleRemoveItem = (id: string) => {
        const item = items.find(i => i.id === id);
        if (item) {
            const feature = availableFeatures.find(f => f.name === item.description);
            if (feature && !feature.isOptional) return;
        }
        setItems(items.filter(i => i.id !== id));
    };

    const moveItemUp = (index: number) => {
        if (index === 0) return;
        const newItems = [...items];
        [newItems[index - 1], newItems[index]] = [newItems[index], newItems[index - 1]];
        setItems(newItems);
    };

    const moveItemDown = (index: number) => {
        if (index === items.length - 1) return;
        const newItems = [...items];
        [newItems[index], newItems[index + 1]] = [newItems[index + 1], newItems[index]];
        setItems(newItems);
    };

    const handleSave = async () => {
        if (!formData.customerId) {
            showWarning(t('quote.alert.customerRequired'));
            return;
        }
        setIsSaving(true);
        try {
            await onSave({ ...formData, items });
            setIsEditMode(false);
        } finally {
            setIsSaving(false);
        }
    };

    const handleCancelEdit = () => {
        if (!initialQuote?.id) {
            onClose();
        } else {
            setFormData(initialQuote);
            setItems(initialQuote.items || []);
            setIsEditMode(false);
        }
    };

    const handleDrawerClose = () => {
        if (isEditMode) {
            handleCancelEdit();
        } else {
            onClose();
        }
    };

    const filteredFeatures = availableFeatures.filter(f => {
        if (f.deploymentTypes && f.deploymentTypes.length > 0) {
            if (!f.deploymentTypes.includes(formData.deploymentType || 'SaaS')) return false;
        }

        if (formData.unitCategory === 'User Count') {
            if (f.unitCategory === 'Concurrency') return false;
        } else if (formData.unitCategory === 'User Concurrency') {
            if (f.unitCategory === 'Product User') return false;
        }

        return true;
    });
    const statusOptions = ['Draft', 'Review', 'Approved', 'Sent', 'Accepted', 'Rejected'].map((status) => ({
        value: status,
        label: t(`status.${status}`),
    }));
    const recipientOptions = [
        { value: 'Customer', label: t('quote.form.recipient.customer') },
        { value: 'Agent', label: t('quote.form.recipient.agent') },
    ];
    const projectOptions = projects
        .filter((project) => project.customerId === formData.customerId)
        .map((project) => ({ value: project.id, label: project.name }));
    const agencyOptions = agencies.map((agency) => ({
        value: agency.id,
        label: `${agency.agencyName} (${agency.agentLevel || 'Personal'})`,
    }));
    const agentLevelOptions = AGENT_LEVELS.map((level) => ({ value: level, label: level }));
    const quoteTypeOptions = [
        { value: 'Standard', label: t('quote.form.type.standard') },
        { value: 'Customized', label: t('quote.form.type.customized') },
    ];
    const payModeOptions = [
        { value: 'Annual', label: t('order.form.payMode.annual') },
        { value: 'OneTime', label: t('order.form.payMode.onetime') },
        { value: 'Installment', label: t('order.form.payMode.installment') },
    ];
    const unitCategoryOptions = [
        { value: 'User Count', label: t('quote.form.unitCategory.userCount') },
        { value: 'User Concurrency', label: t('quote.form.unitCategory.userConcurrency') },
    ];
    const deploymentTypeOptions = [
        { value: 'SaaS', label: t('order.form.deployment.saas') },
        { value: 'Semi-SaaS', label: t('order.form.deployment.semisaas') },
        { value: 'On-Premises', label: t('order.form.deployment.onprem') },
    ];
    const resolveOptionLabel = (
        options: Array<{ value: string; label: string }>,
        value: string | undefined,
        fallback: string = '-'
    ) => options.find((option) => option.value === String(value || ''))?.label || value || fallback;

    const renderItemFormula = (item: QuoteItem) => {
        if (formData.quoteType === 'Customized') return null;
        const feature = availableFeatures.find(f => f.name === item.description);
        if (!feature) return null;

        const basePrice = item.unitPrice;
        const breakdown = getSteppedPriceBreakdown(basePrice, item.quantity, tieredRules);

        let formulaDetails = null;

        if (formData.recipient === 'Agent' && feature.priceDsphere) {
            const discount = agentRules[formData.agentLevel || 'Personal'] || 0;
            const rate = 100 - discount;
            formulaDetails = (
                <>
                    <span className="text-gray-400">{t('quote.calc.orig')}</span>
                    <span>¥{formatCurrency(feature.priceDsphere)}</span>
                    <span className="text-blue-600 font-medium">× {rate}%</span>
                </>
            );
        }

        if (breakdown.length === 1) {
            const b = breakdown[0];
            return (
                <div className="text-[10px] text-gray-500 font-mono mt-1 flex items-center gap-1.5 bg-gray-50/50 w-fit px-1.5 py-0.5 rounded border border-gray-100">
                    <span className="font-semibold text-gray-400">{t('quote.calc.calc')}</span>
                    {formulaDetails && (
                        <>
                            {formulaDetails}
                            <span className="text-gray-300">|</span>
                        </>
                    )}
                    <span>{item.quantity} × ¥{formatCurrency(b.unitPrice)}</span>
                </div>
            );
        }

        const parts = breakdown.map(b => {
            return `${b.count}×¥${formatCurrency(b.unitPrice)}`;
        });

        return (
            <div className="text-[10px] text-gray-500 font-mono mt-1 flex items-center gap-1.5 bg-gray-50/50 w-fit px-1.5 py-0.5 rounded border border-gray-100">
                <span className="font-semibold text-gray-400">{t('quote.calc.calc')}</span>
                {formulaDetails && (
                    <>
                        {formulaDetails}
                        <span className="text-gray-300">|</span>
                    </>
                )}
                <span className="text-blue-600 font-medium">{t('quote.calc.stepped')}</span>
                {parts.join(' + ')}
            </div>
        );
    };

    const footerDeleteAction: StandardDrawerFooterAction | undefined =
        !isEditMode && initialQuote
            ? {
                label: t('common.delete'),
                icon: <Trash2 size={18} />,
                onClick: () => {
                    showDialog(
                        t('common.confirmDelete'),
                        t('common.deleteConfirmMessage'),
                        'danger',
                        async () => await onDelete(initialQuote.id!),
                        t('common.delete')
                    );
                },
                variant: 'danger'
            }
            : undefined;

    const footerRightActions: StandardDrawerFooterAction[] = !isEditMode
        ? [
            { label: t('common.close'), onClick: onClose, variant: 'secondary' }
        ]
        : [
            { label: t('common.cancel'), onClick: handleCancelEdit, variant: 'secondary' },
            {
                label: t('common.save'),
                icon: isSaving
                    ? <span className="animate-spin rounded-full h-4 w-4 border-2 border-white border-t-transparent" />
                    : <Save size={18} />,
                onClick: handleSave,
                variant: 'primary',
                disabled: isSaving
            }
        ];

    return (
        <>
            <StandardDrawer
                isOpen={isOpen}
                onClose={handleDrawerClose}
                title={initialQuote ? t('quote.drawer.title.edit') : t('quote.drawer.title.new')}
                headerIcon={<FileText size={22} />}
                widthClass="w-full md:w-[80vw] md:min-w-[800px]"
                readOnly={!isEditMode}
                onEdit={() => setIsEditMode(true)}
                readOnlyLabel={t('common.readOnly')}
                editLabel={t('common.edit')}
                footerDeleteAction={footerDeleteAction}
                footerRightActions={footerRightActions}
            >
                <div className="space-y-6">

                    {/* Header Info */}
                    <div className={DRAWER_CARD_CLASS}>
                        <h3 className={DRAWER_CARD_TITLE_CLASS}>
                            <span className={DRAWER_CARD_ICON_CLASS}>
                                <FileText size={14} />
                            </span>
                            <span>{tt('quote.drawer.section.basicInfo', 'Quote Information')}</span>
                        </h3>
                        {/* Quote Number — always plain text, full width */}
                        <div>
                            <label className="text-sm font-medium text-gray-700">{t('table.quoteNumber')}</label>
                            <div className="mt-1 text-sm text-gray-900 font-mono leading-6 select-all">{formData.quoteNumber || '-'}</div>
                        </div>

                        {/* Title — full width, second line */}
                        <div>
                            <label className="text-sm font-medium text-gray-700">{t('quote.form.title')}</label>
                            {isEditMode ? (
                                <input
                                    value={formData.title || ''}
                                    onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                                    placeholder={t('quote.form.titlePlaceholder')}
                                />
                            ) : (
                                <div className={READONLY_VALUE_CLASS}>{formData.title || '-'}</div>
                            )}
                        </div>

                        <div className="grid grid-cols-2 gap-4">
                            <div>
                                <label className="text-sm font-medium text-gray-700">{t('table.status')}</label>
                                {isEditMode ? (
                                    <StandardCombox
                                        options={statusOptions}
                                        value={String(formData.status || 'Draft')}
                                        onChange={(value) => setFormData({ ...formData, status: String(value || 'Draft') as any })}
                                        placeholder={t('table.status')}
                                    />
                                ) : (
                                    <div className={READONLY_VALUE_CLASS}>{resolveOptionLabel(statusOptions, String(formData.status || 'Draft'))}</div>
                                )}
                            </div>
                            <div>
                                <label className="text-sm font-medium text-gray-700">{t('quote.form.recipient')}</label>
                                {isEditMode ? (
                                    <StandardCombox
                                        options={recipientOptions}
                                        value={String(formData.recipient || 'Customer')}
                                        onChange={(value) => handleRecipientChange(String(value || 'Customer') as 'Customer' | 'Agent')}
                                        placeholder={t('quote.form.recipient')}
                                    />
                                ) : (
                                    <div className={READONLY_VALUE_CLASS}>{resolveOptionLabel(recipientOptions, String(formData.recipient || 'Customer'))}</div>
                                )}
                            </div>
                        </div>

                        <div className="grid grid-cols-2 gap-4">
                            <div>
                                <label className="text-sm font-medium text-gray-700">{t('quote.form.customer')}</label>
                                {isEditMode ? (
                                    <CustomerSelect
                                        value={formData.customerId || ''}
                                        onChange={(val) => setFormData({ ...formData, customerId: Array.isArray(val) ? (val[0] || '') : val, projectId: '' })}
                                        customers={customers}
                                        required
                                        placeholder={t('project.drawer.selectCustomer')}
                                    />
                                ) : (
                                    <div className="mt-1 text-sm text-gray-900 leading-6">
                                        {(() => {
                                            const c = customers.find(c => String(c.id) === String(formData.customerId));
                                            if (!c) return '-';
                                            return (
                                                <span className="inline-flex items-center gap-2">
                                                    {c.logo ? (
                                                        <img src={c.logo} alt={c.shortName || c.companyName} className="w-5 h-5 rounded-full object-cover border border-gray-100" />
                                                    ) : (
                                                        <span className="w-5 h-5 rounded-full bg-indigo-100 flex items-center justify-center text-indigo-600 text-[10px] font-bold">
                                                            {(c.shortName || c.companyName).charAt(0)}
                                                        </span>
                                                    )}
                                                    {c.shortName || c.companyName}
                                                </span>
                                            );
                                        })()}
                                    </div>
                                )}
                            </div>

                            <div>
                                <label className="text-sm font-medium text-gray-700">{t('quote.form.project')}</label>
                                {isEditMode ? (
                                    <StandardCombox
                                        options={projectOptions}
                                        value={String(formData.projectId || '')}
                                        onChange={(value) => handleProjectChange(String(value || ''))}
                                        disabled={!formData.customerId}
                                        placeholder={t('quote.form.noProject')}
                                    />
                                ) : (
                                    <div className={READONLY_VALUE_CLASS}>{resolveOptionLabel(projectOptions, String(formData.projectId || ''), t('quote.form.noProject'))}</div>
                                )}
                            </div>
                        </div>

                        {formData.recipient === 'Agent' && (
                            <div className="grid grid-cols-2 gap-4">
                                <div>
                                    <label className="text-sm font-medium text-gray-700">{t('quote.form.agency')}</label>
                                    {isEditMode ? (
                                        <StandardCombox
                                            options={agencyOptions}
                                            value={String(formData.agencyId || '')}
                                            onChange={(value) => handleAgencyChange(String(value || ''))}
                                            placeholder={t('agency.searchPlaceholder')}
                                        />
                                    ) : (
                                        <div className={READONLY_VALUE_CLASS}>{resolveOptionLabel(agencyOptions, String(formData.agencyId || ''), '-')}</div>
                                    )}
                                </div>
                                <div>
                                    <label className="text-sm font-medium text-gray-700">{t('quote.form.agentLevel')}</label>
                                    {isEditMode ? (
                                        <StandardCombox
                                            options={agentLevelOptions}
                                            value={String(formData.agentLevel || 'Personal')}
                                            onChange={(value) => handleAgentLevelChange(String(value || 'Personal'))}
                                            disabled={!!formData.agencyId}
                                            placeholder={t('quote.form.agentLevel')}
                                        />
                                    ) : (
                                        <div className={READONLY_VALUE_CLASS}>{resolveOptionLabel(agentLevelOptions, String(formData.agentLevel || 'Personal'))}</div>
                                    )}
                                </div>
                            </div>
                        )}

                        <div className="mt-4">
                            <label className="text-sm font-medium text-gray-700">{t('quote.form.description')}</label>
                            {isEditMode ? (
                                <textarea
                                    value={formData.description || ''}
                                    onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                                    rows={2}
                                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none resize-none mt-1"
                                    placeholder={t('quote.form.descriptionPlaceholder')}
                                />
                            ) : (
                                <div className={READONLY_VALUE_CLASS}>{formData.description || '-'}</div>
                            )}
                        </div>

                        <div className="grid grid-cols-2 gap-4">
                            <div>
                                {isEditMode ? (
                                    <DatePicker
                                        label={t('table.issueDate')}
                                        value={formData.issueDate || ''}
                                        onChange={(val) => setFormData({ ...formData, issueDate: val })}
                                    />
                                ) : (
                                    <>
                                        <label className="text-sm font-medium text-gray-700">{t('table.issueDate')}</label>
                                        <div className="mt-1 text-sm text-gray-900 leading-6">{formData.issueDate || '-'}</div>
                                    </>
                                )}
                            </div>
                            <div>
                                {isEditMode ? (
                                    <DatePicker
                                        label={t('table.validUntil')}
                                        value={formData.validUntil || ''}
                                        onChange={(val) => setFormData({ ...formData, validUntil: val })}
                                    />
                                ) : (
                                    <>
                                        <label className="text-sm font-medium text-gray-700">{t('table.validUntil')}</label>
                                        <div className="mt-1 text-sm text-gray-900 leading-6">{formData.validUntil || '-'}</div>
                                    </>
                                )}
                            </div>
                        </div>

                        <div className="grid grid-cols-2 gap-4">
                            <div>
                                <label className="text-sm font-medium text-gray-700">{t('quote.form.type')}</label>
                                {isEditMode ? (
                                    <StandardCombox
                                        options={quoteTypeOptions}
                                        value={String(formData.quoteType || 'Standard')}
                                        onChange={(value) => setFormData({ ...formData, quoteType: String(value || 'Standard') as any })}
                                        placeholder={t('quote.form.type')}
                                    />
                                ) : (
                                    <div className={READONLY_VALUE_CLASS}>{resolveOptionLabel(quoteTypeOptions, String(formData.quoteType || 'Standard'))}</div>
                                )}
                            </div>
                            <div>
                                <label className="text-sm font-medium text-gray-700">{t('order.form.payMode')}</label>
                                {isEditMode ? (
                                    <StandardCombox
                                        options={payModeOptions}
                                        value={String(formData.payMode || 'Annual')}
                                        onChange={(value) => setFormData({ ...formData, payMode: String(value || 'Annual') as any })}
                                        placeholder={t('order.form.payMode')}
                                    />
                                ) : (
                                    <div className={READONLY_VALUE_CLASS}>{resolveOptionLabel(payModeOptions, String(formData.payMode || 'Annual'))}</div>
                                )}
                            </div>
                        </div>
                    </div>

                    {/* Unit & Pricing */}
                    <div className={DRAWER_CARD_CLASS}>
                        <h3 className={DRAWER_CARD_TITLE_CLASS}>
                            <span className={DRAWER_CARD_ICON_CLASS}>
                                <Users size={14} />
                            </span>
                            <span>{tt('quote.drawer.section.unitPricing', 'Unit & Pricing')}</span>
                        </h3>
                        <div className="grid grid-cols-3 gap-4">
                            <div>
                                <label className="text-sm font-medium text-gray-700">{t('quote.form.unitCategory')}</label>
                                {isEditMode ? (
                                    <StandardCombox
                                        options={unitCategoryOptions}
                                        value={String(formData.unitCategory || 'User Count')}
                                        onChange={(value) => setFormData({ ...formData, unitCategory: String(value || 'User Count') as any })}
                                        placeholder={t('quote.form.unitCategory')}
                                    />
                                ) : (
                                    <div className={READONLY_VALUE_CLASS}>{resolveOptionLabel(unitCategoryOptions, String(formData.unitCategory || 'User Count'))}</div>
                                )}
                            </div>
                            <div>
                                <label className="text-sm font-medium text-gray-700">{t('quote.form.userCount')}</label>
                                {isEditMode ? (
                                    <input
                                        type="number"
                                        min="0"
                                        value={formData.userCount || ''}
                                        onChange={(e) => handleUserCountChange(Number(e.target.value))}
                                        className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                                        placeholder="0"
                                    />
                                ) : (
                                    <div className={READONLY_VALUE_CLASS}>{String(formData.userCount ?? 0)}</div>
                                )}
                            </div>
                            <div>
                                <label className="text-sm font-medium text-gray-700">{t('quote.form.upgradeUnitPrice')}</label>
                                {isEditMode ? (
                                    <div className="relative">
                                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 font-mono">¥</span>
                                        <input
                                            type="number"
                                            min="0"
                                            step="0.01"
                                            value={formData.upgradeUnitPrice || ''}
                                            onChange={(e) => setFormData({ ...formData, upgradeUnitPrice: parseFloat(e.target.value) })}
                                            className="w-full pl-8 pr-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none font-mono"
                                            placeholder="0.00"
                                        />
                                    </div>
                                ) : (
                                    <div className={`${READONLY_VALUE_CLASS} font-mono`}>¥{formatCurrency(formData.upgradeUnitPrice || 0)}</div>
                                )}
                            </div>
                        </div>
                    </div>

                    {/* Product Features Section */}
                    <div className={DRAWER_CARD_CLASS}>
                        <div className="flex justify-between items-center mb-2">
                            <h3 className={DRAWER_CARD_TITLE_CLASS}>
                                <span className={DRAWER_CARD_ICON_CLASS}>
                                    <Package size={14} />
                                </span>
                                <span>{tt('quote.features.title', 'Product Features')}</span>
                            </h3>
                        </div>

                        <div>
                            <label className="text-sm font-medium text-gray-700 mb-1 block">{t('order.form.deploymentType')}</label>
                            {isEditMode ? (
                                <StandardCombox
                                    options={deploymentTypeOptions}
                                    value={String(formData.deploymentType || 'SaaS')}
                                    onChange={(value) => setFormData({ ...formData, deploymentType: String(value || 'SaaS') as any })}
                                    placeholder={t('order.form.deploymentType')}
                                />
                            ) : (
                                <div className={READONLY_VALUE_CLASS}>{resolveOptionLabel(deploymentTypeOptions, String(formData.deploymentType || 'SaaS'))}</div>
                            )}
                        </div>

                        {isEditMode && (
                            <div className="mb-4 relative" ref={dropdownRef}>
                                <label className="text-sm font-medium text-gray-700 mb-1 block">{t('quote.features.select')}</label>
                                <div
                                    className="w-full px-3 py-2.5 border border-gray-300 rounded-lg bg-white flex justify-between items-center cursor-pointer hover:border-blue-400 transition-colors shadow-sm"
                                    onClick={() => setIsFeatureDropdownOpen(!isFeatureDropdownOpen)}
                                >
                                    <span className="text-sm text-gray-600">
                                        {items.length > 0
                                            ? `${items.length} ${t('quote.features.selected')}`
                                            : t('quote.features.selectPlaceholder')}
                                    </span>
                                    <ChevronDown size={16} className={`text-gray-400 transition-transform ${isFeatureDropdownOpen ? 'rotate-180' : ''}`} />
                                </div>

                                {isFeatureDropdownOpen && (
                                    <div className="absolute top-full left-0 w-full mt-1 bg-white border border-gray-200 rounded-lg shadow-xl z-20 max-h-60 overflow-y-auto">
                                        {filteredFeatures.length === 0 ? (
                                            <div className="p-3 text-sm text-gray-400 text-center">{t('quote.features.none')}</div>
                                        ) : (
                                            filteredFeatures.map(f => {
                                                const isSelected = items.some(i => i.description === f.name);
                                                const isMandatory = !f.isOptional;
                                                const price = calculateBasePrice(f, formData.recipient as any, formData.agentLevel, agentRules);
                                                return (
                                                    <div
                                                        key={f.id}
                                                        className={`px-3 py-2.5 flex items-center justify-between border-b border-gray-50 last:border-0 ${isSelected ? 'bg-blue-50/50' : 'hover:bg-blue-50'} ${isMandatory ? 'cursor-not-allowed bg-gray-50 opacity-80' : 'cursor-pointer'}`}
                                                        onClick={() => handleToggleFeature(f)}
                                                    >
                                                        <div className="flex items-center gap-3 flex-1 min-w-0">
                                                            <div className={`w-4 h-4 rounded border flex items-center justify-center transition-colors shrink-0 ${isSelected ? 'bg-blue-600 border-blue-600' : 'border-gray-300 bg-white'}`}>
                                                                {isSelected && <Check size={12} className="text-white" />}
                                                            </div>
                                                            <div className="flex-1 min-w-0">
                                                                <p className={`text-sm font-medium flex items-center gap-2 ${isSelected ? 'text-blue-700' : 'text-gray-700'}`}>
                                                                    {f.name}
                                                                    {isMandatory && <span title={t('quote.form.mandatoryFeature')}><Box size={12} className="text-orange-500" /></span>}
                                                                </p>
                                                                {f.description && (
                                                                    <p className="text-xs text-gray-500 truncate" title={f.description}>{f.description}</p>
                                                                )}
                                                            </div>
                                                        </div>
                                                        <span className="text-xs font-mono text-gray-500 ml-2 shrink-0">~¥{formatCurrency(price)}</span>
                                                    </div>
                                                );
                                            })
                                        )}
                                    </div>
                                )}
                            </div>
                        )}

                        {items.length > 0 ? (
                            <div className="border border-gray-200 rounded-lg overflow-hidden shadow-sm">
                                <table className="w-full text-sm text-left">
                                    <thead className="bg-gray-50 text-gray-500 font-medium border-b border-gray-200">
                                        <tr>
                                            <th className="px-4 py-3">{t('quote.table.featureName')}</th>
                                            {formData.quoteType !== 'Customized' && (
                                                <th className="px-4 py-3 w-28 text-center">{t('quote.table.quantity')}</th>
                                            )}
                                            {formData.recipient === 'Agent' && formData.quoteType !== 'Customized' && (
                                                <th className="px-4 py-3 w-36 text-right text-gray-400 font-normal">{t('quote.table.originalPrice')}</th>
                                            )}
                                            {formData.quoteType !== 'Customized' && (
                                                <>
                                                    <th className="px-4 py-3 w-36 text-right">{t('quote.table.unitPrice')}</th>
                                                    <th className="px-4 py-3 w-36 text-right">{t('quote.table.total')}</th>
                                                </>
                                            )}
                                            {isEditMode && <th className="px-4 py-3 w-12"></th>}
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-gray-100 bg-white">
                                        {items.map((item, index) => {
                                            const feature = availableFeatures.find(f => f.name === item.description);
                                            const isMandatory = feature && !feature.isOptional;
                                            return (
                                                <tr key={item.id} className="hover:bg-gray-50 transition-colors group">
                                                    <td className="px-4 py-2.5">
                                                        <div className="flex flex-col gap-0.5">
                                                            <div className="flex items-center gap-2 flex-wrap">
                                                                <span className="font-medium text-gray-800">
                                                                    {item.description}
                                                                </span>
                                                                {feature?.unitCategory && (
                                                                    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-medium bg-blue-100 text-blue-700 border border-blue-200">
                                                                        {feature.unitCategory}
                                                                    </span>
                                                                )}
                                                            </div>
                                                            {feature?.description && (
                                                                <p className="text-xs text-gray-500 leading-relaxed">
                                                                    {feature.description}
                                                                </p>
                                                            )}
                                                        </div>
                                                        {renderItemFormula(item)}
                                                    </td>
                                                    {formData.quoteType !== 'Customized' && (
                                                        <td className="px-4 py-2.5">
                                                            {isEditMode ? (
                                                                <input
                                                                    type="number"
                                                                    min="1"
                                                                    value={item.quantity}
                                                                    onChange={(e) => handleItemChange(item.id, 'quantity', parseFloat(e.target.value))}
                                                                    className="w-full px-2 py-1.5 border border-gray-300 rounded text-center focus:ring-2 focus:ring-blue-500 outline-none transition-all"
                                                                />
                                                            ) : (
                                                                <div className="text-center font-mono text-gray-900">{item.quantity}</div>
                                                            )}
                                                        </td>
                                                    )}
                                                    {formData.recipient === 'Agent' && formData.quoteType !== 'Customized' && (
                                                        <td className="px-4 py-2.5 text-right font-mono text-gray-400">
                                                            {feature ? `¥${formatCurrency(feature.priceDsphere)}` : '-'}
                                                        </td>
                                                    )}
                                                    {formData.quoteType !== 'Customized' && (
                                                        <>
                                                            <td className="px-4 py-2.5">
                                                                <div className="text-right font-mono text-gray-900">¥{formatCurrency(item.unitPrice)}</div>
                                                            </td>
                                                            <td className="px-4 py-2.5 text-right font-medium text-gray-800 font-mono">
                                                                ¥{formatCurrency(item.amount)}
                                                            </td>
                                                        </>
                                                    )}

                                                    {isEditMode && (
                                                        <td className="px-4 py-2.5">
                                                            <div className="flex items-center justify-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                                                                <div className="flex flex-col gap-0.5">
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => moveItemUp(index)}
                                                                        disabled={index === 0}
                                                                        className="p-0.5 text-gray-400 hover:text-blue-600 disabled:opacity-30 disabled:hover:text-gray-400"
                                                                    >
                                                                        <ChevronUp size={14} />
                                                                    </button>
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => moveItemDown(index)}
                                                                        disabled={index === items.length - 1}
                                                                        className="p-0.5 text-gray-400 hover:text-blue-600 disabled:opacity-30 disabled:hover:text-gray-400"
                                                                    >
                                                                        <ChevronDown size={14} />
                                                                    </button>
                                                                </div>
                                                                {!isMandatory && (
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => handleRemoveItem(item.id)}
                                                                        className="p-1.5 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded transition-colors ml-1"
                                                                        title={t('quote.form.removeItem')}
                                                                    >
                                                                        <Trash2 size={16} />
                                                                    </button>
                                                                )}
                                                            </div>
                                                        </td>
                                                    )}
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                    <tfoot className="bg-gray-50 border-t border-gray-200">
                                        <tr>
                                            {formData.quoteType === 'Customized' ? (
                                                <td colSpan={isEditMode ? 2 : 1} className="px-4 py-3 text-right">
                                                    <div className="flex items-center justify-end gap-3">
                                                        <span className="text-gray-600 font-medium text-xs uppercase tracking-wider">{t('quote.form.totalAmount')}</span>
                                                        <div className="text-right text-gray-900 font-bold text-lg font-mono align-top">
                                                            {isEditMode ? (
                                                                <div className="flex flex-col items-end gap-1">
                                                                    <div className="flex items-center justify-end gap-1">
                                                                        <span className="text-gray-500 font-normal text-sm">¥</span>
                                                                        <input
                                                                            type="number"
                                                                            value={formData.totalAmount}
                                                                            onChange={e => setFormData({ ...formData, totalAmount: parseFloat(e.target.value) })}
                                                                            className="w-32 px-2 py-1 border border-blue-300 rounded text-right font-bold text-lg focus:ring-2 focus:ring-blue-500 outline-none"
                                                                        />
                                                                    </div>
                                                                    <span className="text-[10px] text-blue-600 font-medium tracking-normal">
                                                                        ¥{formatCurrency(formData.totalAmount)}
                                                                    </span>
                                                                    <span className="text-xs text-gray-500 font-normal tracking-normal">
                                                                        {digitToChinese(formData.totalAmount)}
                                                                    </span>
                                                                </div>
                                                            ) : (
                                                                <div className="flex flex-col items-end">
                                                                    <span>¥{formatCurrency(formData.totalAmount)}</span>
                                                                    <span className="text-xs text-gray-500 font-normal mt-0.5 tracking-normal">
                                                                        {digitToChinese(formData.totalAmount)}
                                                                    </span>
                                                                </div>
                                                            )}
                                                        </div>
                                                    </div>
                                                </td>
                                            ) : (
                                                <>
                                                    <td colSpan={formData.recipient === 'Agent' ? 4 : 3} className="px-4 py-3 text-right text-gray-600 font-medium text-xs uppercase tracking-wider">
                                                        <div className="flex flex-col items-end">
                                                            <span>{t('quote.form.totalAmount')}</span>
                                                        </div>
                                                    </td>
                                                    <td className="px-4 py-3 text-right text-gray-900 font-bold text-lg font-mono align-top">
                                                        <div className="flex flex-col items-end">
                                                            <span>¥{formatCurrency(formData.totalAmount)}</span>
                                                            <span className="text-xs text-gray-500 font-normal mt-0.5 tracking-normal">
                                                                {digitToChinese(formData.totalAmount)}
                                                            </span>
                                                        </div>
                                                    </td>
                                                    {isEditMode && <td></td>}
                                                </>
                                            )}
                                        </tr>
                                    </tfoot>
                                </table>
                            </div>
                        ) : (
                            <div className="text-center py-10 border-2 border-dashed border-gray-200 rounded-xl bg-gray-50/50 flex flex-col items-center justify-center text-gray-400">
                                <Box size={32} className="mb-2 opacity-30" />
                                <p className="text-sm">{t('quote.form.noFeaturesYet')}</p>
                            </div>
                        )}

                        {formData.payMode === 'OneTime' && items.length > 0 && (
                            <div className="mt-6 border border-amber-200 rounded-lg overflow-hidden bg-amber-50">
                                <div className="px-4 py-2 border-b border-amber-200 bg-amber-100/50 flex justify-between items-center">
                                    <h4 className="text-sm font-bold text-amber-800 flex items-center gap-2">
                                        <Award size={16} /> {t('quote.form.oneTimeProjection')}
                                    </h4>
                                    <div className="text-xs text-amber-700">
                                        Multiplier: {oneTimeRules.firstYearMultiplier}x, Maintenance: {oneTimeRules.secondYearMaintenance}%
                                    </div>
                                </div>
                                <table className="w-full text-sm">
                                    <thead>
                                        <tr className="border-b border-amber-200 text-amber-800">
                                            <th className="px-4 py-2 text-left">{t('quote.form.firstYearPrice')}</th>
                                            <th className="px-4 py-2 text-right">{t('quote.form.secondYearPrice')}</th>
                                            <th className="px-4 py-2 text-right">{t('quote.form.nYearPrice')}</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        <tr className="bg-white">
                                            <td className="px-4 py-3 font-mono font-medium text-amber-900">
                                                ¥{formatCurrency((formData.totalAmount || 0) * oneTimeRules.firstYearMultiplier)}
                                                <span className="text-xs text-amber-600 block font-normal">
                                                    (Total × {oneTimeRules.firstYearMultiplier})
                                                </span>
                                            </td>
                                            <td className="px-4 py-3 text-right font-mono font-medium text-amber-900">
                                                ¥{formatCurrency((formData.totalAmount || 0) * oneTimeRules.firstYearMultiplier * (oneTimeRules.secondYearMaintenance / 100))}
                                                <span className="text-xs text-amber-600 block font-normal">
                                                    ({oneTimeRules.secondYearMaintenance}% of 1st Year)
                                                </span>
                                            </td>
                                            <td className="px-4 py-3 text-right font-mono font-medium text-amber-900">
                                                ¥{formatCurrency((formData.totalAmount || 0) * oneTimeRules.firstYearMultiplier * (oneTimeRules.secondYearMaintenance / 100))}
                                                <span className="text-xs text-amber-600 block font-normal">
                                                    ({oneTimeRules.secondYearMaintenance}% of 1st Year)
                                                </span>
                                            </td>
                                        </tr>
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </div>

                    {/* Notes */}
                    <div className={DRAWER_CARD_CLASS}>
                        <h3 className={DRAWER_CARD_TITLE_CLASS}>
                            <span className={DRAWER_CARD_ICON_CLASS}>
                                <FileText size={14} />
                            </span>
                            <span>{tt('quote.form.notesTerms', 'Notes')}</span>
                        </h3>
                        {isEditMode ? (
                            <textarea
                                value={formData.notes || ''}
                                onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                                className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none resize-none h-24"
                                placeholder={t('quote.form.notesPlaceholder')}
                            />
                        ) : (
                            <div>
                                <div className={READONLY_LABEL_CLASS}>{t('quote.form.notesTerms')}</div>
                                <div className={READONLY_VALUE_CLASS}>{formData.notes || '-'}</div>
                            </div>
                        )}
                    </div>

                </div>
            </StandardDrawer>

            <ConfirmDialog {...dialogConfig} onCancel={closeDialog} />
        </>
    );
};

export default QuoteDrawer;
