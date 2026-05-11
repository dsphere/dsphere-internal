
import React, { useState, useEffect } from 'react';
import { useLanguage } from '../../contexts/useLanguage';
import { useNotification } from '../../contexts/useNotification';
import { api } from '../../services/api';
import { reportUsage } from '../../utils/reportUsage';
import { Customer, ProductLine, ProductRequirement } from '../../types';
import RichTextEditor from '../uicontrols/RichTextEditor';
import CustomerSelect from '../uicontrols/CustomerSelect';
import DatePicker from '../uicontrols/DatePicker';
import ProductLineMultiSelect from '../uicontrols/ProductLineMultiSelect';
import ProductRequirementMultiSelect from '../uicontrols/ProductRequirementMultiSelect';
import { Loader2, FileText, Link2, AlignLeft } from 'lucide-react';
import StandardDrawer from '../uicontrols/StandardDrawer';
import StandardCombox from '../uicontrols/StandardCombox';

interface TicketRequirementDrawerProps {
    isOpen: boolean;
    onClose: () => void;
    ticketId: string;
    requirementId?: string;
    requirement?: any | null; // TicketRequirement
    onSaved: () => void;
    customers: Customer[];
    productLines: ProductLine[];
    productRequirements?: ProductRequirement[];
    tickets?: any[];
    defaultCustomerIds?: string[];
    defaultProductLineIds?: string[];
}

interface RequirementFormData {
    ticketId: string;
    title: string;
    description: string;
    priority: 'High' | 'Medium' | 'Low';
    status: string;
    customerIds: string[];
    expectedDeliveryDate: string;
    productLineIds: string[];
    productRequirementIds: string[];
}

const TicketRequirementDrawer: React.FC<TicketRequirementDrawerProps> = ({
    isOpen,
    onClose,
    ticketId,
    requirementId,
    requirement,
    onSaved,
    customers,
    productLines,
    productRequirements: passedProductRequirements,
    tickets,
    defaultCustomerIds = [],
    defaultProductLineIds = []
}) => {
    const { t } = useLanguage();
    const { showNotification } = useNotification();
    const tt = (key: string, fallback: string) => {
        const translated = t(key);
        return translated && translated !== key ? translated : fallback;
    };
    const cardClass = 'bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4';
    const cardTitleClass = 'text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2';
    const cardTitleIconClass = 'w-6 h-6 rounded bg-gray-100 text-gray-500 border border-gray-200 flex items-center justify-center shrink-0';

    const [loading, setLoading] = useState(false);
    const [saving, setSaving] = useState(false);
    const [productRequirements, setProductRequirements] = useState<ProductRequirement[]>([]);

    const [formData, setFormData] = useState<RequirementFormData>({
        ticketId: ticketId || '',
        title: '',
        description: '',
        priority: 'Medium',
        status: 'Pending',
        customerIds: [],
        expectedDeliveryDate: '',
        productLineIds: [],
        productRequirementIds: []
    });
    const ticketOptions = (tickets || []).map((ticket: any) => ({
        value: String(ticket.id),
        label: String(ticket.title || ticket.id || '')
    }));
    const priorityOptions = [
        { value: 'High', label: tt('requirement.priority.high', 'High') },
        { value: 'Medium', label: tt('requirement.priority.medium', 'Medium') },
        { value: 'Low', label: tt('requirement.priority.low', 'Low') },
    ];
    const statusOptions = [
        { value: 'Pending', label: tt('requirement.status.pending', 'Pending') },
        { value: 'In Progress', label: tt('requirement.status.inProgress', 'In Progress') },
        { value: 'Completed', label: tt('requirement.status.completed', 'Completed') },
        { value: 'Cancelled', label: tt('requirement.status.cancelled', 'Cancelled') },
    ];

    const getSelectedTicketDefaults = () => {
        const selectedTicket = tickets?.find((ticket: any) => String(ticket.id) === String(ticketId));
        if (!selectedTicket) {
            return {
                customerIds: defaultCustomerIds,
                productLineIds: defaultProductLineIds
            };
        }

        const customerIds = selectedTicket.customerId
            ? [String(selectedTicket.customerId)]
            : (Array.isArray(selectedTicket.customerIds) ? selectedTicket.customerIds.map((id: any) => String(id)) : defaultCustomerIds);

        let productLineIds = defaultProductLineIds;
        if (Array.isArray(selectedTicket.productLineIds)) {
            productLineIds = selectedTicket.productLineIds.map((id: any) => String(id));
        } else if (selectedTicket.productLineId) {
            productLineIds = [String(selectedTicket.productLineId)];
        }

        return { customerIds, productLineIds };
    };

    useEffect(() => {
        if (isOpen && !passedProductRequirements) {
            loadProductRequirements();
        } else if (passedProductRequirements) {
            setProductRequirements(passedProductRequirements);
        }
    }, [isOpen, passedProductRequirements]);

    useEffect(() => {
        if (isOpen && requirement) {
            // Edit mode
            // Remove "CUSREQ - " prefix if present when editing to avoid duplicating it if logic elsewhere adds it?
            // Actually ProjectDrawerRequirements logic had `title: titleWithoutPrefix`.
            // Let's keep it simple for now and just set the title.
            const titleWithoutPrefix = requirement.title?.replace(/^CUSREQ\s*-\s*/i, '') || '';

            setFormData({
                ticketId: requirement.ticketId || ticketId || '',
                title: titleWithoutPrefix,
                description: requirement.description || '',
                priority: requirement.priority || 'Medium',
                status: requirement.status || 'Pending',
                customerIds: requirement.customerIds || [],
                expectedDeliveryDate: requirement.expectedDeliveryDate
                    ? new Date(requirement.expectedDeliveryDate).toISOString().split('T')[0]
                    : '',
                productLineIds: requirement.productLineIds || [],
                productRequirementIds: requirement.productRequirementIds || []
            });
        } else if (isOpen) {
            // Add mode - reset
            const selectedDefaults = getSelectedTicketDefaults();
            setFormData({
                ticketId: ticketId || '',
                title: '',
                description: '',
                priority: 'Medium',
                status: 'Pending',
                customerIds: selectedDefaults.customerIds,
                expectedDeliveryDate: '',
                productLineIds: selectedDefaults.productLineIds,
                productRequirementIds: []
            });
        }
    }, [isOpen, requirement, ticketId, tickets, defaultCustomerIds, defaultProductLineIds]);

    const loadProductRequirements = async () => {
        try {
            const reqs = await api.getProductRequirements();
            setProductRequirements(reqs);
        } catch (error) {
            console.error('Failed to load product requirements', error);
        }
    };

    const handleSave = async () => {
        if (!formData.title.trim()) {
            showNotification(t('requirement.error.titleRequired') || 'Title is required', 'error');
            return;
        }

        if (!formData.ticketId) {
            showNotification(t('requirement.error.ticketRequired') || 'Ticket is required', 'error');
            return;
        }

        try {
            setSaving(true);

            const dataToSave = {
                ...formData,
                title: `CUSREQ - ${formData.title.replace(/^CUSREQ\s*-\s*/i, '')}` // Enforce prefix
            };

            if (requirementId) {
                await api.updateTicketRequirement(requirementId, dataToSave);
                reportUsage('TICKETS', 'requirements');
                showNotification(t('requirement.update.success') || 'Requirement updated successfully', 'success');
            } else {
                await api.createTicketRequirement(dataToSave);
                reportUsage('TICKETS', 'requirements');
                showNotification(t('requirement.create.success') || 'Requirement created successfully', 'success');
            }

            onSaved();
            onClose();
        } catch (error) {
            console.error('Error saving ticket requirement:', error);
            showNotification(t('requirement.error.save') || 'Failed to save requirement', 'error');
        } finally {
            setSaving(false);
        }
    };

    return (
        <StandardDrawer
            isOpen={isOpen}
            onClose={onClose}
            title={requirementId ? t('requirement.editRequirement') : t('requirement.newRequirement')}
            widthClass="MiddleDrawerWidth"
            footerRightActions={[
                {
                    id: 'cancel',
                    label: t('requirement.cancel') || 'Cancel',
                    onClick: onClose,
                    variant: 'secondary',
                },
                {
                    id: 'save',
                    label: saving ? 'Saving...' : (requirementId ? (t('requirement.update') || 'Update') : (t('requirement.create') || 'Create')),
                    onClick: handleSave,
                    disabled: saving,
                    icon: saving ? <Loader2 className="animate-spin" size={16} /> : undefined,
                    variant: 'primary',
                },
            ]}
        >
            {loading ? (
                <div className="flex items-center justify-center py-12">
                    <Loader2 className="animate-spin text-blue-600" size={48} />
                </div>
            ) : (
                <div className="space-y-5">
                    <div className={cardClass}>
                        <h3 className={cardTitleClass}>
                            <span className={cardTitleIconClass}>
                                <FileText size={14} />
                            </span>
                            <span>{tt('requirement.drawer.basicInfo', 'Basic Info')}</span>
                        </h3>
                        <div>
                            <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">
                                {tt('requirement.form.title', 'Title')} <span className="text-red-500">*</span>
                            </label>
                            <div className="relative">
                                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500 font-medium pointer-events-none">
                                    CUSREQ -
                                </span>
                                <input
                                    type="text"
                                    value={formData.title}
                                    onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                                    className="w-full pl-24 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all"
                                    placeholder={tt('requirement.form.title.placeholder', 'Enter requirement title')}
                                />
                            </div>
                        </div>

                        {tickets && tickets.length > 0 && (
                            <div>
                                <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">
                                    {tt('requirement.form.ticket', 'Ticket')} <span className="text-red-500">*</span>
                                </label>
                                <StandardCombox
                                    options={ticketOptions}
                                    value={formData.ticketId}
                                    onChange={(value) => setFormData({ ...formData, ticketId: String(value || '') })}
                                    placeholder={tt('requirement.form.ticket.select', 'Select a ticket...')}
                                    searchPlaceholder={tt('requirement.form.ticket.search', 'Search ticket...')}
                                    className="w-full"
                                />
                            </div>
                        )}

                        <div className="grid grid-cols-2 gap-4">
                            <div>
                                <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">{tt('requirement.form.priority', 'Priority')}</label>
                                <StandardCombox
                                    options={priorityOptions}
                                    value={formData.priority}
                                    onChange={(value) => setFormData({ ...formData, priority: String(value) as RequirementFormData['priority'] })}
                                    placeholder={tt('requirement.form.priority.select', 'Select priority')}
                                    className="w-full"
                                />
                            </div>
                            <div>
                                <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">{tt('requirement.form.status', 'Status')}</label>
                                <StandardCombox
                                    options={statusOptions}
                                    value={formData.status}
                                    onChange={(value) => setFormData({ ...formData, status: String(value) })}
                                    placeholder={tt('requirement.form.status.select', 'Select status')}
                                    className="w-full"
                                />
                            </div>
                        </div>
                    </div>

                    <div className={cardClass}>
                        <h3 className={cardTitleClass}>
                            <span className={cardTitleIconClass}>
                                <Link2 size={14} />
                            </span>
                            <span>{tt('requirement.drawer.relations', 'Relations')}</span>
                        </h3>
                        <div>
                            <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">{tt('requirement.form.productLines', 'Product Lines')}</label>
                            <ProductLineMultiSelect
                                selectedIds={formData.productLineIds}
                                onChange={(ids) => setFormData({ ...formData, productLineIds: ids })}
                                productLines={productLines}
                            />
                        </div>

                        <CustomerSelect
                            value={formData.customerIds}
                            onChange={(ids) => setFormData({ ...formData, customerIds: ids as string[] })}
                            customers={customers}
                            multiple
                        />

                        <ProductRequirementMultiSelect
                            selectedIds={formData.productRequirementIds}
                            onChange={(ids) => setFormData({ ...formData, productRequirementIds: ids })}
                            requirements={productRequirements}
                        />

                        <DatePicker
                            label={tt('requirement.form.deliveryDate', 'Expected Delivery Date')}
                            value={formData.expectedDeliveryDate}
                            onChange={(date) => setFormData({ ...formData, expectedDeliveryDate: date })}
                            placeholder={tt('requirement.form.deliveryDate.placeholder', 'Select date')}
                        />
                    </div>

                    <div className={cardClass}>
                        <h3 className={cardTitleClass}>
                            <span className={cardTitleIconClass}>
                                <AlignLeft size={14} />
                            </span>
                            <span>{tt('requirement.drawer.description', 'Description')}</span>
                        </h3>
                        <div>
                            <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">{tt('requirement.form.description', 'Description')}</label>
                            <RichTextEditor
                                value={formData.description}
                                onChange={(val) => setFormData({ ...formData, description: val })}
                                className="h-[200px]"
                            />
                        </div>
                    </div>
                </div>
            )}
        </StandardDrawer>
    );
};

export default TicketRequirementDrawer;
