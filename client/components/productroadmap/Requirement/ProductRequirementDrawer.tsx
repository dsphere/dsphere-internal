import React, { useState, useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useSearchParams } from 'react-router-dom';
import { useLanguage } from '../../../contexts/useLanguage';
import { useNotification } from '../../../contexts/useNotification';
import { api } from '../../../services/api';
import { X, Save, Loader2, Trash2, FolderKanban, AlignLeft, Rocket, Pencil, ChevronDown, Check, Layout } from 'lucide-react';
import StandardDrawer from '../../uicontrols/StandardDrawer';
import DatePicker from '../../uicontrols/DatePicker';
import CustomerSelect from '../../uicontrols/CustomerSelect';
import ProductLineMultiSelect from '../../uicontrols/ProductLineMultiSelect';
import ProjectMultiSelect from '../../uicontrols/ProjectMultiSelect';
import CustomerRequirementMultiSelect from '../../uicontrols/CustomerRequirementMultiSelect';
import MemberSingleSelect from '../../uicontrols/MemberSingleSelect';
import PRDDocumentSelect from '../../uicontrols/PRDDocumentSelect';
import RichTextEditor from '../../uicontrols/RichTextEditor';
import ConfirmDialog from '../../uicontrols/ConfirmDialog';
import StatusBadge from '../../uicontrols/StatusBadge';
import UserNameAvatar from '../../uicontrols/UserNameAvatar';
import { useDialog } from '../../../hooks/useDialog';
import { PRDDocument } from '../../../types';
import { formatDateForDisplay } from '../../../utils/dateDisplay';
import { normalizeIterationStatus } from '../../../utils/iterationStatus';

interface ProductRequirementDrawerProps {
    isOpen: boolean;
    onClose: () => void;
    onSaved: () => void;
    requirementId?: string;
    readOnly?: boolean;
    /** When true, render only form content inside parent panel (no second drawer). Use with onCancelEdit to exit edit mode. */
    embedInPanel?: boolean;
    /** Called when user exits edit mode (e.g. clicks Done). Only used when embedInPanel is true. */
    onCancelEdit?: () => void;
}

interface RequirementFormData {
    title: string;
    description: string;
    priority: 'Low' | 'Medium' | 'High' | 'Critical';
    status: 'Pending' | 'In Progress' | 'Completed' | 'Cancelled';
    source: 'Sales Project' | 'Ticket' | 'Internal' | 'RDProject' | string;
    expectedDeliveryDate: string;
    productManagerId?: string;
    projectIds: string[];
    ticketIds: string[];
    customerIds: string[];
    productLineIds: string[];
    featureIds: number[];  // product_line_features.id (involved features)
    requirementField: string;  // Field from sales project
    projectRequirementId?: string;  // ID of the source project requirement (UUID)
    prdId?: string;
}

const normalizeToDateInput = (value?: string | Date | null): string => {
    if (!value) return '';
    const formatted = formatDateForDisplay(value, '');
    return /^\d{4}-\d{2}-\d{2}$/.test(formatted) ? formatted : '';
};

const richTextToPlainText = (value?: string | null): string => {
    const html = String(value || '').trim();
    if (!html) return '';
    if (typeof window === 'undefined' || typeof document === 'undefined') {
        return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    }
    const temp = document.createElement('div');
    temp.innerHTML = html;
    return (temp.textContent || temp.innerText || '').replace(/\s+/g, ' ').trim();
};

const resolveI18nText = (t: (key: string) => string, key: string, fallback: string) => {
    const value = t(key);
    if (!value || value === key) return fallback;
    return value;
};

const AUTO_SAVE_DEBOUNCE_MS = 800;

const ProductRequirementDrawer: React.FC<ProductRequirementDrawerProps> = ({
    isOpen,
    onClose,
    onSaved,
    requirementId,
    readOnly = false,
    embedInPanel = false,
    onCancelEdit
}) => {
    const { t } = useLanguage();
    const tt = (key: string, fallback: string) => {
        const translated = t(key);
        return translated && translated !== key ? translated : fallback;
    };
    const { showNotification } = useNotification();
    const { dialogConfig, showDialog, closeDialog } = useDialog();
    const [searchParams] = useSearchParams();
    const [loading, setLoading] = useState(false);
    const [saving, setSaving] = useState(false);
    const [deleting, setDeleting] = useState(false);
    const [isReadOnlyMode, setIsReadOnlyMode] = useState(readOnly);


    // Use local state for tab management; when embedInPanel use OVERVIEW/DESCRIPTION/ITERATIONS
    const [activeTab, setActiveTab] = useState<'DETAILS' | 'OVERVIEW' | 'DESCRIPTION' | 'ITERATIONS'>('DETAILS');

    const [customers, setCustomers] = useState<any[]>([]);
    const [productLines, setProductLines] = useState<any[]>([]);
    const [projects, setProjects] = useState<any[]>([]);
    const [members, setMembers] = useState<any[]>([]);
    const [customerRequirements, setCustomerRequirements] = useState<any[]>([]);
    const [prdDocuments, setPrdDocuments] = useState<PRDDocument[]>([]);
    const [projectRequirements, setProjectRequirements] = useState<any[]>([]);
    const [iterations, setIterations] = useState<any[]>([]);
    const [requirementViewData, setRequirementViewData] = useState<any | null>(null);
    const [allFeatures, setAllFeatures] = useState<Array<{ id: number; product_line_id: string; feature_name?: string; page_menu?: string }>>([]);
    const [featureSearchTerm, setFeatureSearchTerm] = useState('');
    const [isFeatureDropdownOpen, setIsFeatureDropdownOpen] = useState(false);
    const featureDropdownRef = useRef<HTMLDivElement>(null);
    const featureTriggerRef = useRef<HTMLButtonElement | null>(null);
    const [featureDropdownRect, setFeatureDropdownRect] = useState<{ top: number; left: number; width: number } | null>(null);
    const autoSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const lastSavedFormDataRef = useRef<string>('');

    const [formData, setFormData] = useState<RequirementFormData>({
        title: '',
        description: '',
        priority: 'Medium',
        status: 'Pending',
        source: 'Internal',
        expectedDeliveryDate: '',
        productManagerId: undefined,
        projectIds: [],
        ticketIds: [],
        customerIds: [],
        productLineIds: [],
        featureIds: [],
        requirementField: '',
        projectRequirementId: undefined,
        prdId: undefined
    });
    const formDataRef = useRef<RequirementFormData>(formData);
    formDataRef.current = formData;
    const viewRequirementTitle = useMemo(
        () => resolveI18nText(t, 'requirement.viewRequirement', 'View Requirement'),
        [t]
    );

    useEffect(() => {
        if (isOpen) {
            setIsReadOnlyMode(readOnly);
        }
    }, [isOpen, readOnly]);

    useEffect(() => {
        if (isOpen) {
            setActiveTab(embedInPanel ? 'OVERVIEW' : 'DETAILS');
            if (isReadOnlyMode) {
                if (requirementId) {
                    loadRequirement();
                } else {
                    resetForm();
                    setIterations([]);
                    setRequirementViewData(null);
                }
                return;
            }

            loadData();
            if (requirementId) {
                loadRequirement();
            } else {
                resetForm();
                setIterations([]);
                setRequirementViewData(null);
            }
        }
    }, [isOpen, requirementId, isReadOnlyMode]);

    // Fetch project requirements when projectIds change
    useEffect(() => {
        if (isReadOnlyMode) return;
        const fetchProjectRequirements = async () => {
            if (formData.projectIds.length > 0) {
                try {
                    // Fetch requirements from all selected projects
                    const allRequirements = await Promise.all(
                        formData.projectIds.map(projectId => api.getProjectRequirements(projectId))
                    );
                    // Flatten and deduplicate requirements
                    const flatRequirements = allRequirements.flat();
                    const uniqueRequirements = Array.from(
                        new Map(flatRequirements.map(req => [req.title, req])).values()
                    );
                    setProjectRequirements(uniqueRequirements);
                } catch (error) {
                    console.error('Failed to load project requirements:', error);
                    setProjectRequirements([]);
                }
            } else {
                setProjectRequirements([]);
            }
        };

        fetchProjectRequirements();
    }, [formData.projectIds, isReadOnlyMode]);

    // Auto-populate all fields when requirement is selected
    useEffect(() => {
        if (isReadOnlyMode) return;
        if (formData.requirementField && projectRequirements.length > 0) {
            const selectedRequirement = projectRequirements.find(
                req => req.title === formData.requirementField
            );

            if (selectedRequirement) {
                // Merge existing IDs with requirement IDs (avoid duplicates)
                const newCustomerIds = Array.from(new Set([
                    ...formData.customerIds,
                    ...(selectedRequirement.customerIds || [])
                ]));

                const newProductLineIds = Array.from(new Set([
                    ...formData.productLineIds,
                    ...(selectedRequirement.productLineIds || [])
                ]));

                setFormData(prev => ({
                    ...prev,
                    // Auto-fill title if empty (preserves user input)
                    title: prev.title || selectedRequirement.title || '',
                    // Auto-fill description if empty (preserves user input)
                    description: prev.description || selectedRequirement.description || '',
                    // Auto-fill priority
                    priority: selectedRequirement.priority || prev.priority,
                    // Auto-fill status
                    status: selectedRequirement.status || prev.status,
                    // Auto-fill expected delivery date if available (convert ISO to YYYY-MM-DD)
                    expectedDeliveryDate: selectedRequirement.expectedDeliveryDate
                        ? normalizeToDateInput(selectedRequirement.expectedDeliveryDate)
                        : prev.expectedDeliveryDate,
                    // Store the project requirement ID for mapping
                    projectRequirementId: selectedRequirement.id,
                    // Merge customer and product line IDs
                    customerIds: newCustomerIds,
                    productLineIds: newProductLineIds
                }));
            }
        }
    }, [formData.requirementField, projectRequirements, isReadOnlyMode]);

    // Auto-populate fields when customer requirements (ticket requirements) are selected
    useEffect(() => {
        if (isReadOnlyMode) return;
        if (formData.ticketIds.length > 0 && customerRequirements.length > 0) {
            // Get the most recently selected customer requirement
            const lastSelectedId = formData.ticketIds[formData.ticketIds.length - 1];
            const selectedRequirement = customerRequirements.find(req => req.id === lastSelectedId);

            if (selectedRequirement) {
                // Merge existing IDs with requirement IDs (avoid duplicates)
                const newCustomerIds = Array.from(new Set([
                    ...formData.customerIds,
                    ...(selectedRequirement.customerIds || [])
                ]));

                const newProductLineIds = Array.from(new Set([
                    ...formData.productLineIds,
                    ...(selectedRequirement.productLineIds || [])
                ]));

                setFormData(prev => ({
                    ...prev,
                    // Auto-fill title if empty (preserves user input)
                    title: prev.title || selectedRequirement.title || '',
                    // Auto-fill description if empty (preserves user input)
                    description: prev.description || selectedRequirement.description || '',
                    // Auto-fill priority
                    priority: selectedRequirement.priority || prev.priority,
                    // Auto-fill status
                    status: selectedRequirement.status || prev.status,
                    // Auto-fill expected delivery date if available (convert ISO to YYYY-MM-DD)
                    expectedDeliveryDate: selectedRequirement.expectedDeliveryDate
                        ? normalizeToDateInput(selectedRequirement.expectedDeliveryDate)
                        : prev.expectedDeliveryDate,
                    // Merge customer and product line IDs
                    customerIds: newCustomerIds,
                    productLineIds: newProductLineIds
                }));
            }
        }
    }, [formData.ticketIds, customerRequirements, isReadOnlyMode]);


    const loadData = async () => {
        try {
            const [customersData, productLinesData, projectsData, membersData, customerRequirementsData, prdDocumentsData] = await Promise.all([
                api.getCustomerDirectory(),
                api.getProductLines(),
                api.getProjects(),
                api.getCustomerDirectoryMembers(),
                api.getAllCustomerRequirements(),
                api.getPRDDocuments()
            ]);
            setCustomers(customersData);
            setProductLines(productLinesData);
            setProjects(projectsData);
            setMembers(membersData || []);
            setCustomerRequirements(customerRequirementsData);
            setPrdDocuments(prdDocumentsData || []);
        } catch (error) {
            console.error('Failed to load data:', error);
            showNotification(t('common.loadError'), 'error');
        }
    };

    const loadRequirement = async () => {
        if (!requirementId) return;
        try {
            setLoading(true);
            const data = await api.getProductRequirement(requirementId);
            setRequirementViewData(data || null);

            // Strip "REQ -" prefix if present
            const titleWithoutPrefix = data.title?.replace(/^REQ\s*-\s*/i, '') || '';

            const nextFormData = {
                title: titleWithoutPrefix,
                description: data.description || '',
                priority: data.priority || 'Medium',
                status: data.status || 'Pending',
                source: data.source || 'Internal',
                expectedDeliveryDate: normalizeToDateInput(data.expectedDeliveryDate || data.expected_delivery_date),
                productManagerId: data.productManagerId
                    ? String(data.productManagerId)
                    : (data.product_manager_id ? String(data.product_manager_id) : undefined),
                projectIds: data.projectIds || [],
                ticketIds: data.ticketIds || [],
                customerIds: data.customerIds || [],
                productLineIds: data.productLineIds || [],
                featureIds: Array.isArray(data.featureIds) ? data.featureIds.map((x: number | string) => Number(x)).filter((n: number) => Number.isFinite(n)) : [],
                requirementField: data.requirementField || '',
                projectRequirementId: data.projectRequirementId,
                prdId: data.prdId || undefined
            };
            setFormData(nextFormData);
            lastSavedFormDataRef.current = JSON.stringify(nextFormData);

            // Load iterations in the background (don't block form display)
            loadIterationsFromData(data).catch(err => {
                console.error('Failed to load iterations:', err);
            });
        } catch (error) {
            console.error('Failed to load requirement:', error);
            showNotification(t('requirement.error.load'), 'error');
        } finally {
            // Always set loading to false to show the form
            setLoading(false);
        }
    };

    const loadIterationsFromData = async (requirementData: any) => {
        try {
            const iterationIds = requirementData.iterationIds || [];

            if (iterationIds.length === 0) {
                setIterations([]);
                return;
            }

            // Fetch all iterations by their IDs
            const iterationPromises = iterationIds.map((id: string) =>
                api.getIterationById(id).catch(err => {
                    console.error(`Failed to load iteration ${id}:`, err);
                    return null;
                })
            );

            const fetchedIterations = await Promise.all(iterationPromises);
            const validIterations = fetchedIterations.filter(it => it !== null);

            setIterations(validIterations);
        } catch (error) {
            console.error('Failed to load iterations:', error);
            setIterations([]);
        }
    };

    const resetForm = () => {
        setFormData({
            title: '',
            description: '',
            priority: 'Medium',
            status: 'Pending',
            source: 'Internal',
            expectedDeliveryDate: '',
            productManagerId: undefined,
            projectIds: [],
            ticketIds: [],
            customerIds: [],
            productLineIds: [],
            featureIds: [],
            requirementField: '',
            prdId: undefined
        });
        setRequirementViewData(null);
    };

    // Load function list (quotation function items) from selected product lines for 涉及功能
    useEffect(() => {
        if (!isOpen) return;
        if (!formData.productLineIds.length) {
            setAllFeatures([]);
            return;
        }
        let active = true;
        (async () => {
            try {
                const results = await Promise.all(
                    formData.productLineIds.map((lineId: string) => api.getQuotationFunctionItemsByProductLine(lineId))
                );
                const flat = results.flat();
                const dedupMap = new Map<number, { id: number; product_line_id: string; feature_name?: string; page_menu?: string }>();
                flat.forEach((f: any) => dedupMap.set(f.id, { id: f.id, product_line_id: f.product_line_id || '', feature_name: f.feature_name, page_menu: f.page_menu || '' }));
                if (active) setAllFeatures(Array.from(dedupMap.values()));
            } catch (error) {
                console.error('Failed to load function items by product line', error);
                if (active) setAllFeatures([]);
            }
        })();
        return () => { active = false; };
    }, [isOpen, formData.productLineIds]);

    // Keep only feature IDs that still exist in current options when options change
    useEffect(() => {
        if (allFeatures.length === 0) return;
        const validIds = new Set(allFeatures.map((f) => f.id));
        setFormData((prev) => {
            const next = prev.featureIds.filter((id) => validIds.has(id));
            if (next.length === prev.featureIds.length) return prev;
            return { ...prev, featureIds: next };
        });
    }, [allFeatures]);

    const featurePortalRef = useRef<HTMLDivElement>(null);
    useEffect(() => {
        const onClickOutside = (event: MouseEvent) => {
            const target = event.target as Node;
            if (
                featureDropdownRef.current?.contains(target) ||
                featurePortalRef.current?.contains(target)
            ) return;
            setIsFeatureDropdownOpen(false);
        };
        if (isFeatureDropdownOpen) document.addEventListener('mousedown', onClickOutside);
        return () => document.removeEventListener('mousedown', onClickOutside);
    }, [isFeatureDropdownOpen]);

    // Auto-save when embedded in panel (edit in place); save latest form data from ref when timer fires
    useEffect(() => {
        if (!embedInPanel || !requirementId || isReadOnlyMode) return;
        const current = JSON.stringify(formData);
        if (current === lastSavedFormDataRef.current) return;

        if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
        autoSaveTimerRef.current = setTimeout(() => {
            autoSaveTimerRef.current = null;
            const data = formDataRef.current;
            if (!data.title.trim()) return;
            const fullTitle = `REQ - ${data.title.trim()}`;
            const dataToSave = { ...data, title: fullTitle };
            setSaving(true);
            api.updateProductRequirement(requirementId, dataToSave)
                .then(() => {
                    showNotification(t('requirement.update.success'), 'success');
                    lastSavedFormDataRef.current = JSON.stringify(data);
                    onSaved();
                })
                .catch((err) => {
                    console.error('Failed to auto-save requirement:', err);
                    showNotification(t('requirement.error.save'), 'error');
                })
                .finally(() => setSaving(false));
        }, AUTO_SAVE_DEBOUNCE_MS);
        return () => {
            if (autoSaveTimerRef.current) {
                clearTimeout(autoSaveTimerRef.current);
                autoSaveTimerRef.current = null;
            }
        };
    }, [embedInPanel, requirementId, isReadOnlyMode, formData]);

    const relationCoverage = {
        salesProject: formData.projectIds.length > 0,
        prd: !!formData.prdId,
        rdTask: formData.ticketIds.length > 0
    };

    const readonlyDetails = useMemo(() => {
        const managerName = String(requirementViewData?.productManagerName || '').trim()
            || (formData.productManagerId ? (members.find((m: any) => String(m.id) === String(formData.productManagerId))?.name || String(formData.productManagerId)) : '');
        const productLineNames = Array.isArray(requirementViewData?.productLineNames) && requirementViewData.productLineNames.length > 0
            ? requirementViewData.productLineNames
            : (Array.isArray(formData.productLineIds) ? formData.productLineIds : []);
        const customerNames = Array.isArray(requirementViewData?.customerNames) && requirementViewData.customerNames.length > 0
            ? requirementViewData.customerNames
            : (Array.isArray(formData.customerIds) ? formData.customerIds : []);
        const projectNames = Array.isArray(requirementViewData?.projectNames) && requirementViewData.projectNames.length > 0
            ? requirementViewData.projectNames
            : (Array.isArray(formData.projectIds) ? formData.projectIds : []);
        const ticketTitles = Array.isArray(requirementViewData?.ticketTitles) && requirementViewData.ticketTitles.length > 0
            ? requirementViewData.ticketTitles
            : (Array.isArray(formData.ticketIds) ? formData.ticketIds : []);
        const prdName = String(requirementViewData?.prdName || '').trim() || String(formData.prdId || '').trim();
        const plainDescription = richTextToPlainText(formData.description);

        const createdByDisplay = String(requirementViewData?.createdByName || requirementViewData?.createdBy || '').trim();
        const fields = [
            { label: t('requirement.form.title') || 'Title', value: formData.title ? `REQ - ${formData.title}` : '' },
            { label: t('requirement.form.source') || 'Source', value: formData.source || '' },
            { label: t('requirement.createdBy') || 'Created By', value: createdByDisplay },
            { label: t('requirement.form.productManager') || 'Manager', value: managerName },
            { label: t('requirement.form.priority') || 'Priority', value: formData.priority || '' },
            { label: t('requirement.form.status') || 'Status', value: formData.status || '' },
            { label: t('requirement.form.deliveryDate') || 'Due Date', value: formData.expectedDeliveryDate || '' },
            { label: t('requirement.form.prd') || 'PRD', value: prdName },
            { label: t('requirement.form.productLines') || 'Product Lines', value: productLineNames.join(', ') },
            { label: t('requirement.form.involvedFeatures') || '涉及功能', value: allFeatures.filter((f) => formData.featureIds.includes(f.id)).map((f) => f.feature_name || String(f.id)).join(', ') || '-' },
            { label: t('requirement.form.customers') || 'Customers', value: customerNames.join(', ') },
            { label: t('requirement.salesProject') || 'Sales Project', value: projectNames.join(', ') },
            { label: t('requirement.ticket') || 'Ticket', value: ticketTitles.join(', ') },
            { label: t('requirement.requirementField') || 'Requirement Field', value: formData.requirementField || '' },
            { label: t('requirement.form.description') || 'Description', value: plainDescription }
        ];

        return fields.filter((item) => String(item.value || '').trim().length > 0);
    }, [formData, requirementViewData, members, allFeatures, t]);

    const performSave = async (closeAfterSave: boolean) => {
        if (!formData.title.trim()) {
            showNotification(t('requirement.error.titleRequired'), 'error');
            return;
        }

        try {
            setSaving(true);

            const fullTitle = `REQ - ${formData.title.trim()}`;
            const dataToSave = { ...formData, title: fullTitle };

            if (requirementId) {
                await api.updateProductRequirement(requirementId, dataToSave);
                showNotification(t('requirement.update.success'), 'success');
                lastSavedFormDataRef.current = JSON.stringify(formData);
            } else {
                await api.createProductRequirement(dataToSave);
                showNotification(t('requirement.create.success'), 'success');
            }
            onSaved();
            if (closeAfterSave) onClose();
        } catch (error) {
            console.error('Failed to save requirement:', error);
            showNotification(t('requirement.error.save'), 'error');
        } finally {
            setSaving(false);
        }
    };

    const handleSave = () => void performSave(!embedInPanel);

    const doDeleteRequirement = async () => {
        if (!requirementId) return;

        try {
            setDeleting(true);
            await api.deleteProductRequirement(requirementId);
            showNotification(t('requirement.delete.success'), 'success');
            onSaved();
            if (embedInPanel && onCancelEdit) onCancelEdit();
            else onClose();
        } catch (error) {
            console.error('Failed to delete requirement:', error);
            showNotification(t('requirement.error.delete'), 'error');
        } finally {
            setDeleting(false);
        }
    };

    const handleDelete = () => {
        if (!requirementId) return;
        showDialog(
            t('requirement.deleteTitle') || t('common.delete'),
            t('requirement.deleteConfirm'),
            'danger',
            doDeleteRequirement,
            t('common.delete')
        );
    };

    if (!isOpen) return null;
    if (typeof document === 'undefined' && !embedInPanel) return null;

    const tabClass = (tabId: string) => {
        const active = activeTab === tabId;
        return `pb-2 border-b-2 transition-colors flex items-center gap-2 whitespace-nowrap ${active ? 'border-white text-white' : 'border-transparent text-blue-100 hover:text-white'}`;
    };
    const tabsBlock = requirementId ? (
        <div className="flex gap-6 text-sm font-medium overflow-x-auto mt-4">
            {embedInPanel ? (
                <>
                    <button onClick={() => setActiveTab('OVERVIEW')} className={tabClass('OVERVIEW')}>
                        <Layout size={16} />
                        {t('project.drawer.tab.overview') || 'Overview'}
                    </button>
                    <button onClick={() => setActiveTab('DESCRIPTION')} className={tabClass('DESCRIPTION')}>
                        <AlignLeft size={16} />
                        {t('requirement.form.description') || 'Description'}
                    </button>
                    <button onClick={() => setActiveTab('ITERATIONS')} className={tabClass('ITERATIONS')}>
                        <Rocket size={16} />
                        {t('requirement.drawer.tab.iterations')}
                        {iterations.length > 0 && (
                            <span className="px-1.5 py-0.5 text-xs rounded-full bg-white/20 text-white">
                                {iterations.length}
                            </span>
                        )}
                    </button>
                </>
            ) : (
                <>
                    <button onClick={() => setActiveTab('DETAILS')} className={tabClass('DETAILS')}>
                        <AlignLeft size={16} />
                        {t('requirement.drawer.tab.details')}
                    </button>
                    <button onClick={() => setActiveTab('ITERATIONS')} className={tabClass('ITERATIONS')}>
                        <Rocket size={16} />
                        {t('requirement.drawer.tab.iterations')}
                        {iterations.length > 0 && (
                            <span className="px-1.5 py-0.5 text-xs rounded-full bg-white/20 text-white">
                                {iterations.length}
                            </span>
                        )}
                    </button>
                </>
            )}
        </div>
    ) : null;

    const standaloneTabItems = requirementId ? [
        { id: 'DETAILS', label: t('requirement.drawer.tab.details'), icon: <AlignLeft size={16} />, isActive: activeTab === 'DETAILS', onClick: () => setActiveTab('DETAILS') },
        { id: 'ITERATIONS', label: t('requirement.drawer.tab.iterations'), icon: <Rocket size={16} />, isActive: activeTab === 'ITERATIONS', onClick: () => setActiveTab('ITERATIONS'), badge: iterations.length > 0 ? iterations.length : undefined },
    ] : [];

    const standaloneFooterDelete = !isReadOnlyMode && requirementId ? {
        id: 'delete',
        label: deleting ? t('common.deleting') : t('requirement.delete'),
        onClick: handleDelete,
        icon: deleting ? <Loader2 className="animate-spin" size={16} /> : <Trash2 size={16} />,
        disabled: saving || deleting,
        variant: 'danger' as const
    } : undefined;

    const standaloneFooterRight = isReadOnlyMode
        ? [
            ...(requirementId ? [{
                id: 'edit',
                label: t('common.edit') || 'Edit',
                onClick: () => setIsReadOnlyMode(false),
                icon: <Pencil size={16} />,
                disabled: saving || deleting,
                variant: 'secondary' as const
            }] : []),
            {
                id: 'close',
                label: t('common.close') || 'Close',
                onClick: onClose,
                disabled: saving || deleting,
                variant: 'secondary' as const
            }
        ]
        : [
            {
                id: 'cancel',
                label: t('requirement.cancel'),
                onClick: onClose,
                disabled: saving || deleting,
                variant: 'secondary' as const
            },
            {
                id: 'save',
                label: saving ? t('common.saving') : (requirementId ? t('requirement.update') : t('requirement.create')),
                onClick: handleSave,
                icon: saving ? <Loader2 className="animate-spin" size={16} /> : <Save size={16} />,
                disabled: saving || loading || deleting,
                variant: 'primary' as const
            }
        ];

    const contentBody = (
        <>
            {loading ? (
                <div className="flex items-center justify-center h-64">
                    <Loader2 className="animate-spin text-indigo-600" size={48} />
                </div>
            ) : (
                <>
                    {/* Embed: Overview tab */}
                    {embedInPanel && activeTab === 'OVERVIEW' && (
                        <div className="p-6 space-y-6">
                            <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-visible">
                                <div className="px-5 py-4 border-b border-gray-100 bg-gray-50/80 rounded-t-xl">
                                    <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2">
                                        <span className="w-6 h-6 rounded bg-gray-100 text-gray-500 border border-gray-200 flex items-center justify-center shrink-0">
                                            <FolderKanban size={14} />
                                        </span>
                                        <span>{tt('project.drawer.tab.overview', 'Overview')}</span>
                                    </h3>
                                </div>
                                <div className="p-5 space-y-5">
                                    <div>
                                        <label className="block text-sm font-medium text-gray-700 mb-1.5">{t('requirement.form.title')} <span className="text-red-500">*</span></label>
                                        <div className="relative">
                                            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-sm pointer-events-none">REQ -</span>
                                            <input
                                                type="text"
                                                value={formData.title}
                                                onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                                                placeholder={t('requirement.form.title.placeholder')}
                                                className="w-full pl-14 pr-3 py-2.5 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
                                            />
                                        </div>
                                    </div>
                                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                                        <div>
                                            <label className="block text-sm font-medium text-gray-700 mb-1.5">{t('requirement.form.priority')}</label>
                                            <select value={formData.priority} onChange={(e) => setFormData({ ...formData, priority: e.target.value as any })} className="w-full px-3 py-2.5 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500">
                                                <option value="Low">{t('requirement.priority.low')}</option>
                                                <option value="Medium">{t('requirement.priority.medium')}</option>
                                                <option value="High">{t('requirement.priority.high')}</option>
                                                <option value="Critical">{t('requirement.priority.critical')}</option>
                                            </select>
                                        </div>
                                        <div>
                                            <label className="block text-sm font-medium text-gray-700 mb-1.5">{t('requirement.form.status')}</label>
                                            <select value={formData.status} onChange={(e) => setFormData({ ...formData, status: e.target.value as any })} className="w-full px-3 py-2.5 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500">
                                                <option value="Pending">{t('requirement.status.pending')}</option>
                                                <option value="In Progress">{t('requirement.status.inprogress')}</option>
                                                <option value="Completed">{t('requirement.status.completed')}</option>
                                                <option value="Cancelled">{t('requirement.status.cancelled')}</option>
                                            </select>
                                        </div>
                                        <div>
                                            <label className="block text-sm font-medium text-gray-700 mb-1.5">{t('requirement.form.deliveryDate')}</label>
                                            <DatePicker value={formData.expectedDeliveryDate} onChange={(date) => setFormData({ ...formData, expectedDeliveryDate: date })} placeholder={t('requirement.form.deliveryDate.placeholder')} />
                                        </div>
                                    </div>
                                    <div>
                                        <label className="block text-sm font-medium text-gray-700 mb-1.5">{t('requirement.form.productManager')}</label>
                                        <MemberSingleSelect members={members} selectedId={formData.productManagerId} onChange={(id) => setFormData({ ...formData, productManagerId: id ? String(id) : undefined })} placeholder={t('requirement.form.productManager.placeholder')} />
                                    </div>
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                        <div>
                                            <label className="block text-sm font-medium text-gray-700 mb-1.5">{t('requirement.form.productLines')}</label>
                                            <ProductLineMultiSelect productLines={productLines} selectedIds={formData.productLineIds} onChange={(ids) => setFormData({ ...formData, productLineIds: ids, featureIds: [] })} showLabel={false} />
                                        </div>
                                        <div>
                                            <label className="block text-sm font-medium text-gray-700 mb-1.5">{t('requirement.form.customers')}</label>
                                            <CustomerSelect customers={customers} value={formData.customerIds} onChange={(ids) => setFormData({ ...formData, customerIds: ids as string[] })} multiple={true} placeholder={t('requirement.form.customers.placeholder')} />
                                        </div>
                                    </div>
                                    <div>
                                        <label className="block text-sm font-medium text-gray-700 mb-1.5">{t('requirement.form.involvedFeatures') || '涉及功能'}</label>
                                        {formData.productLineIds.length === 0 ? (
                                            <p className="text-sm text-gray-500 py-2">{t('requirement.form.involvedFeatures.selectProductLinesFirst') || '请先选择产品线'}</p>
                                        ) : allFeatures.length === 0 ? (
                                            <p className="text-sm text-gray-500 py-2">{t('requirement.form.involvedFeatures.noFeatures') || '当前产品线暂无功能'}</p>
                                        ) : (
                                            <div className="relative" ref={featureDropdownRef}>
                                                <button
                                                    ref={featureTriggerRef}
                                                    type="button"
                                                    onClick={() => {
                                                        const next = !isFeatureDropdownOpen;
                                                        if (next && featureTriggerRef.current) {
                                                            const r = featureTriggerRef.current.getBoundingClientRect();
                                                            setFeatureDropdownRect({ top: r.bottom, left: r.left, width: r.width });
                                                        } else if (!next) setFeatureDropdownRect(null);
                                                        setIsFeatureDropdownOpen(next);
                                                    }}
                                                    className="w-full px-3 py-2 border border-gray-300 rounded-lg bg-white hover:border-gray-400 focus:ring-2 focus:ring-indigo-500 transition-colors text-left min-h-[42px] flex items-center justify-between"
                                                >
                                                    <div className="flex-1 min-w-0">
                                                        {formData.featureIds.length === 0 ? (
                                                            <span className="text-sm text-gray-400">{t('requirement.form.involvedFeatures.placeholder') || '选择涉及功能...'}</span>
                                                        ) : (
                                                            <div className="flex flex-wrap gap-1.5">
                                                                {allFeatures.filter((f) => formData.featureIds.includes(f.id)).map((feature) => (
                                                                    <span
                                                                        key={feature.id}
                                                                        className="inline-flex items-center gap-1 px-2 py-1 rounded bg-indigo-50 text-indigo-700 text-xs font-medium max-w-[220px]"
                                                                    >
                                                                        <span className="truncate">{feature.feature_name || String(feature.id)}</span>
                                                                        <span
                                                                            role="button"
                                                                            tabIndex={0}
                                                                            className="hover:bg-indigo-100 rounded p-0.5 cursor-pointer inline-flex"
                                                                            onClick={(e) => {
                                                                                e.stopPropagation();
                                                                                setFormData((prev) => ({ ...prev, featureIds: prev.featureIds.filter((id) => id !== feature.id) }));
                                                                            }}
                                                                            onKeyDown={(e) => {
                                                                                if (e.key === 'Enter' || e.key === ' ') {
                                                                                    e.preventDefault();
                                                                                    e.stopPropagation();
                                                                                    setFormData((prev) => ({ ...prev, featureIds: prev.featureIds.filter((id) => id !== feature.id) }));
                                                                                }
                                                                            }}
                                                                        >
                                                                            <X size={12} />
                                                                        </span>
                                                                    </span>
                                                                ))}
                                                            </div>
                                                        )}
                                                    </div>
                                                    <ChevronDown size={16} className={`text-gray-400 ml-2 flex-shrink-0 transition-transform ${isFeatureDropdownOpen ? 'rotate-180' : ''}`} />
                                                </button>
                                            </div>
                                        )}
                                    </div>
                                </div>
                            </div>
                        </div>
                    )}

                    {/* Embed: Description tab */}
                    {embedInPanel && activeTab === 'DESCRIPTION' && (
                        <div className="p-6">
                            <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
                                <div className="px-5 py-4 border-b border-gray-100 bg-gray-50/80">
                                    <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2">
                                        <span className="w-6 h-6 rounded bg-gray-100 text-gray-500 border border-gray-200 flex items-center justify-center shrink-0">
                                            <AlignLeft size={14} />
                                        </span>
                                        <span>{tt('requirement.form.description', 'Description')}</span>
                                    </h3>
                                </div>
                                <div className="p-5">
                                    <RichTextEditor value={formData.description} onChange={(value) => setFormData({ ...formData, description: value })} placeholder={t('requirement.form.description.placeholder')} className="min-h-[280px]" />
                                </div>
                            </div>
                        </div>
                    )}

                    {/* Details Tab (standalone only) */}
                    {activeTab === 'DETAILS' && (
                        isReadOnlyMode ? (
                            <div className="space-y-6">
                                <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
                                    <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-4 flex items-center gap-2">
                                        <span className="w-6 h-6 rounded bg-gray-100 text-gray-500 border border-gray-200 flex items-center justify-center shrink-0">
                                            <FolderKanban size={14} />
                                        </span>
                                        <span>{tt('project.drawer.tab.overview', 'Overview')}</span>
                                    </h3>
                                    {readonlyDetails.length > 0 ? (
                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                            {readonlyDetails.map((field) => {
                                                const isLongText = field.label === (t('requirement.form.description') || 'Description');
                                                return (
                                                    <div key={field.label} className={isLongText ? 'md:col-span-2' : ''}>
                                                        <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">
                                                            {field.label}
                                                        </div>
                                                        <div className="text-sm text-gray-900 mt-1 whitespace-pre-wrap break-words">
                                                            {field.value}
                                                        </div>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    ) : (
                                        <div className="text-sm text-gray-500">
                                            {t('common.noData') || 'No data'}
                                        </div>
                                    )}
                                </div>

                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                    <div className="bg-white p-5 rounded-xl border border-emerald-200 shadow-sm">
                                        <div className="text-xs font-semibold text-emerald-700 uppercase tracking-wider mb-2">
                                            {t('requirement.drawer.coveredRelations')}
                                        </div>
                                        <div className="text-sm text-emerald-800">
                                            {[
                                                relationCoverage.salesProject ? t('requirement.drawer.relation.salesProject') : null,
                                                relationCoverage.prd ? t('requirement.drawer.relation.prdDocument') : null,
                                                relationCoverage.rdTask ? t('requirement.drawer.relation.rdTask') : null
                                            ].filter(Boolean).join(', ') || (t('common.none') || 'None')}
                                        </div>
                                    </div>
                                    <div className="bg-white p-5 rounded-xl border border-rose-200 shadow-sm">
                                        <div className="text-xs font-semibold text-rose-700 uppercase tracking-wider mb-2">
                                            {t('requirement.drawer.missingRelations')}
                                        </div>
                                        <div className="text-sm text-rose-800">
                                            {[
                                                !relationCoverage.salesProject ? t('requirement.drawer.relation.salesProject') : null,
                                                !relationCoverage.prd ? t('requirement.drawer.relation.prdDocument') : null,
                                                !relationCoverage.rdTask ? t('requirement.drawer.relation.rdTask') : null
                                            ].filter(Boolean).join(', ') || (t('common.none') || 'None')}
                                        </div>
                                    </div>
                                </div>
                            </div>
                        ) : (
                        <div className="p-6 space-y-5">
                            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-5">
                                <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2">
                                    <span className="w-6 h-6 rounded bg-gray-100 text-gray-500 border border-gray-200 flex items-center justify-center shrink-0">
                                        <FolderKanban size={14} />
                                    </span>
                                    <span>{tt('project.drawer.tab.overview', 'Overview')}</span>
                                </h3>
                                <div>
                                    <label className="block text-sm font-semibold text-gray-700 mb-2">
                                        {t('requirement.form.title')} <span className="text-red-500">*</span>
                                    </label>
                                    <div className="relative">
                                        <span className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-500 font-medium pointer-events-none">
                                            REQ -
                                        </span>
                                        <input
                                            type="text"
                                            value={formData.title}
                                            onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                                            placeholder={t('requirement.form.title.placeholder')}
                                            className="w-full pl-[60px] pr-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                                        />
                                    </div>
                                </div>
                                {requirementId && (
                                    <div>
                                        <label className="block text-sm font-semibold text-gray-700 mb-2">
                                            {t('requirement.createdBy')}
                                        </label>
                                        <div className="w-full px-4 py-2 border border-gray-200 rounded-lg bg-gray-50">
                                            <UserNameAvatar
                                                name={requirementViewData?.createdByName || requirementViewData?.createdBy || '-'}
                                                avatarSize={22}
                                            />
                                        </div>
                                    </div>
                                )}
                            </div>

                            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-5">
                                <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2">
                                    <span className="w-6 h-6 rounded bg-gray-100 text-gray-500 border border-gray-200 flex items-center justify-center shrink-0">
                                        <Layout size={14} />
                                    </span>
                                    <span>{tt('requirement.form.source', 'Source')}</span>
                                </h3>
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                    <div>
                                        <label className="block text-sm font-semibold text-gray-700 mb-2">
                                            {t('requirement.form.source')}
                                        </label>
                                        <select
                                            value={formData.source}
                                            onChange={(e) => setFormData({ ...formData, source: e.target.value as any })}
                                            className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                                        >
                                            <option value="Sales Project">{t('requirement.source.salesProject')}</option>
                                            <option value="Ticket">{t('requirement.source.ticket')}</option>
                                            <option value="Internal">{t('requirement.source.internal')}</option>
                                            <option value="RDProject">{t('requirement.source.rdproject')}</option>
                                        </select>
                                    </div>
                                    <div>
                                        <label className="block text-sm font-semibold text-gray-700 mb-2">
                                            {t('requirement.form.productManager')}
                                        </label>
                                        <MemberSingleSelect
                                            members={members}
                                            selectedId={formData.productManagerId}
                                            onChange={(selectedId) => setFormData({
                                                ...formData,
                                                productManagerId: selectedId ? String(selectedId) : undefined
                                            })}
                                            placeholder={t('requirement.form.productManager.placeholder')}
                                        />
                                    </div>
                                </div>
                                <div>
                                    <label className="block text-sm font-semibold text-gray-700 mb-2">
                                        {t('requirement.form.prd')}
                                    </label>
                                    <PRDDocumentSelect
                                        documents={prdDocuments}
                                        selectedIds={formData.prdId ? [formData.prdId] : []}
                                        onChange={(ids) => setFormData({ ...formData, prdId: ids[0] || undefined })}
                                        placeholder={t('requirement.form.prd.placeholder')}
                                        selectionMode="single"
                                    />
                                </div>
                                {formData.source === 'Sales Project' && (
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                        <div>
                                            <label className="block text-sm font-semibold text-gray-700 mb-2">
                                                {t('requirement.salesProject')}
                                            </label>
                                            <ProjectMultiSelect
                                                projects={projects}
                                                selectedIds={formData.projectIds}
                                                onChange={(projectIds) => setFormData({ ...formData, projectIds })}
                                                placeholder={t('requirement.selectProjects')}
                                            />
                                        </div>
                                        <div>
                                            <label className="block text-sm font-semibold text-gray-700 mb-2">
                                                {t('requirement.requirementField')}
                                            </label>
                                            <select
                                                value={formData.requirementField}
                                                onChange={(e) => setFormData({ ...formData, requirementField: e.target.value })}
                                                className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                                                disabled={projectRequirements.length === 0}
                                            >
                                                <option value="">
                                                    {projectRequirements.length === 0
                                                        ? t('requirement.requirementField.noRequirements')
                                                        : t('requirement.requirementField.placeholder')
                                                    }
                                                </option>
                                                {projectRequirements.map((req) => (
                                                    <option key={req.id} value={req.title}>
                                                        {req.title}
                                                    </option>
                                                ))}
                                            </select>
                                        </div>
                                    </div>
                                )}
                                {formData.source === 'Ticket' && (
                                    <div>
                                        <CustomerRequirementMultiSelect
                                            requirements={customerRequirements}
                                            selectedIds={formData.ticketIds}
                                            onChange={(ticketIds) => setFormData({ ...formData, ticketIds })}
                                            label={t('requirement.ticket')}
                                            placeholder={t('requirement.selectTickets')}
                                        />
                                    </div>
                                )}
                            </div>

                            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-5">
                                <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2">
                                    <span className="w-6 h-6 rounded bg-gray-100 text-gray-500 border border-gray-200 flex items-center justify-center shrink-0">
                                        <Layout size={14} />
                                    </span>
                                    <span>{tt('requirement.form.productLines', 'Product Lines')}</span>
                                </h3>
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                    <div>
                                        <label className="block text-sm font-semibold text-gray-700 mb-2">
                                            {t('requirement.form.productLines')}
                                        </label>
                                        <ProductLineMultiSelect
                                            productLines={productLines}
                                            selectedIds={formData.productLineIds}
                                            onChange={(ids) => setFormData({ ...formData, productLineIds: ids, featureIds: [] })}
                                            showLabel={false}
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-sm font-semibold text-gray-700 mb-2">
                                            {t('requirement.form.customers')}
                                        </label>
                                        <CustomerSelect
                                            customers={customers}
                                            value={formData.customerIds}
                                            onChange={(ids) => setFormData({ ...formData, customerIds: ids as string[] })}
                                            multiple={true}
                                            placeholder={t('requirement.form.customers.placeholder')}
                                        />
                                    </div>
                                </div>
                                <div>
                                    <label className="block text-sm font-semibold text-gray-700 mb-2">
                                        {t('requirement.form.involvedFeatures') || '涉及功能'}
                                    </label>
                                    {formData.productLineIds.length === 0 ? (
                                        <p className="text-sm text-gray-500 py-2">{t('requirement.form.involvedFeatures.selectProductLinesFirst') || '请先选择产品线'}</p>
                                    ) : allFeatures.length === 0 ? (
                                        <p className="text-sm text-gray-500 py-2">{t('requirement.form.involvedFeatures.noFeatures') || '当前产品线暂无功能'}</p>
                                    ) : (
                                        <div className="relative" ref={featureDropdownRef}>
                                            <button
                                                ref={featureTriggerRef}
                                                type="button"
                                                onClick={() => {
                                                    const next = !isFeatureDropdownOpen;
                                                    if (next && featureTriggerRef.current) {
                                                        const r = featureTriggerRef.current.getBoundingClientRect();
                                                        setFeatureDropdownRect({ top: r.bottom, left: r.left, width: r.width });
                                                    } else if (!next) setFeatureDropdownRect(null);
                                                    setIsFeatureDropdownOpen(next);
                                                }}
                                                className="w-full px-3 py-2 border border-gray-300 rounded-lg bg-white hover:border-gray-400 focus:ring-2 focus:ring-indigo-500 transition-colors text-left min-h-[42px] flex items-center justify-between"
                                            >
                                                <div className="flex-1 min-w-0">
                                                    {formData.featureIds.length === 0 ? (
                                                        <span className="text-sm text-gray-400">{t('requirement.form.involvedFeatures.placeholder') || '选择涉及功能...'}</span>
                                                    ) : (
                                                        <div className="flex flex-wrap gap-1.5">
                                                            {allFeatures.filter((f) => formData.featureIds.includes(f.id)).map((feature) => (
                                                                <span
                                                                    key={feature.id}
                                                                    className="inline-flex items-center gap-1 px-2 py-1 rounded bg-indigo-50 text-indigo-700 text-xs font-medium max-w-[220px]"
                                                                >
                                                                    <span className="truncate">{feature.feature_name || String(feature.id)}</span>
                                                                    <button
                                                                        type="button"
                                                                        className="hover:bg-indigo-100 rounded p-0.5"
                                                                        onClick={(e) => {
                                                                            e.stopPropagation();
                                                                            setFormData((prev) => ({ ...prev, featureIds: prev.featureIds.filter((id) => id !== feature.id) }));
                                                                        }}
                                                                    >
                                                                        <X size={12} />
                                                                    </button>
                                                                </span>
                                                            ))}
                                                        </div>
                                                    )}
                                                </div>
                                                <ChevronDown size={16} className={`text-gray-400 ml-2 flex-shrink-0 transition-transform ${isFeatureDropdownOpen ? 'rotate-180' : ''}`} />
                                            </button>
                                        </div>
                                    )}
                                </div>
                            </div>

                            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-5">
                                <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2">
                                    <span className="w-6 h-6 rounded bg-gray-100 text-gray-500 border border-gray-200 flex items-center justify-center shrink-0">
                                        <Rocket size={14} />
                                    </span>
                                    <span>{tt('requirement.form.deliveryDate', 'Delivery Date')}</span>
                                </h3>
                                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                    <div>
                                        <label className="block text-sm font-semibold text-gray-700 mb-2">
                                            {t('requirement.form.deliveryDate')}
                                        </label>
                                        <DatePicker
                                            value={formData.expectedDeliveryDate}
                                            onChange={(date) => setFormData({ ...formData, expectedDeliveryDate: date })}
                                            placeholder={t('requirement.form.deliveryDate.placeholder')}
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-sm font-semibold text-gray-700 mb-2">
                                            {t('requirement.form.priority')}
                                        </label>
                                        <select
                                            value={formData.priority}
                                            onChange={(e) => setFormData({ ...formData, priority: e.target.value as any })}
                                            className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                                        >
                                            <option value="Low">{t('requirement.priority.low')}</option>
                                            <option value="Medium">{t('requirement.priority.medium')}</option>
                                            <option value="High">{t('requirement.priority.high')}</option>
                                            <option value="Critical">{t('requirement.priority.critical')}</option>
                                        </select>
                                    </div>
                                    <div>
                                        <label className="block text-sm font-semibold text-gray-700 mb-2">
                                            {t('requirement.form.status')}
                                        </label>
                                        <select
                                            value={formData.status}
                                            onChange={(e) => setFormData({ ...formData, status: e.target.value as any })}
                                            className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                                        >
                                            <option value="Pending">{t('requirement.status.pending')}</option>
                                            <option value="In Progress">{t('requirement.status.inprogress')}</option>
                                            <option value="Completed">{t('requirement.status.completed')}</option>
                                            <option value="Cancelled">{t('requirement.status.cancelled')}</option>
                                        </select>
                                    </div>
                                </div>
                            </div>

                            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
                                <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2">
                                    <span className="w-6 h-6 rounded bg-gray-100 text-gray-500 border border-gray-200 flex items-center justify-center shrink-0">
                                        <Pencil size={14} />
                                    </span>
                                    <span>{tt('requirement.form.description', 'Description')}</span>
                                </h3>
                                <div>
                                    <RichTextEditor
                                        value={formData.description}
                                        onChange={(value) => setFormData({ ...formData, description: value })}
                                        placeholder={t('requirement.form.description.placeholder')}
                                        className="min-h-[200px]"
                                    />
                                </div>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4">
                                    <div className="text-xs font-semibold text-emerald-700 uppercase tracking-wider mb-2">
                                        {t('requirement.drawer.coveredRelations')}
                                    </div>
                                    <div className="space-y-1 text-sm text-emerald-800">
                                        <div>{relationCoverage.salesProject ? t('requirement.drawer.relation.salesProject') : '-'}</div>
                                        <div>{relationCoverage.prd ? t('requirement.drawer.relation.prdDocument') : '-'}</div>
                                        <div>{relationCoverage.rdTask ? t('requirement.drawer.relation.rdTask') : '-'}</div>
                                    </div>
                                </div>
                                <div className="rounded-lg border border-rose-200 bg-rose-50 p-4">
                                    <div className="text-xs font-semibold text-rose-700 uppercase tracking-wider mb-2">
                                        {t('requirement.drawer.missingRelations')}
                                    </div>
                                    <div className="space-y-1 text-sm text-rose-800">
                                        <div>{!relationCoverage.salesProject ? t('requirement.drawer.relation.salesProject') : '-'}</div>
                                        <div>{!relationCoverage.prd ? t('requirement.drawer.relation.prdDocument') : '-'}</div>
                                        <div>{!relationCoverage.rdTask ? t('requirement.drawer.relation.rdTask') : '-'}</div>
                                    </div>
                                </div>
                            </div>
                        </div>
                        )
                    )}

                    {/* Iterations Tab */}
                    {activeTab === 'ITERATIONS' && (
                        embedInPanel ? (
                            <div className="p-6">
                                <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
                                    <div className="px-5 py-4 border-b border-gray-100 bg-gray-50/80">
                                        <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2">
                                            <span className="w-6 h-6 rounded bg-gray-100 text-gray-500 border border-gray-200 flex items-center justify-center shrink-0">
                                                <Layout size={14} />
                                            </span>
                                            <span>{tt('requirement.iterations.linkedTitle', 'Linked Iterations ({count})').replace('{count}', String(iterations.length))}</span>
                                        </h3>
                                    </div>
                                    <div className="p-5">
                                        {iterations.length === 0 ? (
                                            <div className="text-center py-12">
                                                <div className="text-gray-400 mb-2">
                                                    <svg className="w-16 h-16 mx-auto" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
                                                    </svg>
                                                </div>
                                                <p className="text-gray-500 font-medium">{t('requirement.iterations.noneLinked')}</p>
                                                <p className="text-sm text-gray-400 mt-1">{t('requirement.iterations.notPartOfAny')}</p>
                                            </div>
                                        ) : (
                                            <div className="space-y-3">
                                                {iterations.map((iteration: any) => (
                                                    <div key={iteration.id} className="border border-gray-200 rounded-lg p-4 hover:border-indigo-300 hover:bg-indigo-50/30 transition-colors">
                                                        <div className="flex items-start justify-between">
                                                            <div className="flex-1">
                                                                <h4 className="font-semibold text-gray-900 mb-1">{iteration.name}</h4>
                                                                {iteration.goalDescription && <p className="text-sm text-gray-600 mb-2 line-clamp-2">{iteration.goalDescription}</p>}
                                                                <div className="flex flex-wrap gap-2 text-xs">
                                                                    {iteration.priority && <span className={`px-2 py-1 rounded-full font-medium ${iteration.priority === 'Critical' ? 'bg-red-100 text-red-700' : iteration.priority === 'High' ? 'bg-orange-100 text-orange-700' : iteration.priority === 'Medium' ? 'bg-blue-100 text-blue-700' : 'bg-gray-100 text-gray-700'}`}>{iteration.priority}</span>}
                                                                    {iteration.status != null && iteration.status !== '' && <StatusBadge status={normalizeIterationStatus(iteration.status)} size="xs" />}
                                                                    {iteration.startDate && iteration.endDate && <span className="px-2 py-1 bg-gray-100 text-gray-700 rounded-full">{new Date(iteration.startDate).toLocaleDateString()} - {new Date(iteration.endDate).toLocaleDateString()}</span>}
                                                                </div>
                                                            </div>
                                                        </div>
                                                    </div>
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                </div>
                            </div>
                        ) : (
                            <div>
                                <h3 className="text-lg font-semibold text-gray-800 mb-4">
                                    {(t('requirement.iterations.linkedTitle') || 'Linked Iterations ({count})').replace('{count}', String(iterations.length))}
                                </h3>
                                {iterations.length === 0 ? (
                                    <div className="text-center py-12">
                                        <div className="text-gray-400 mb-2">
                                            <svg className="w-16 h-16 mx-auto" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
                                            </svg>
                                        </div>
                                        <p className="text-gray-500 font-medium">{t('requirement.iterations.noneLinked')}</p>
                                        <p className="text-sm text-gray-400 mt-1">{t('requirement.iterations.notPartOfAny')}</p>
                                    </div>
                                ) : (
                                    <div className="space-y-3">
                                        {iterations.map((iteration: any) => (
                                            <div key={iteration.id} className="border border-gray-200 rounded-lg p-4 hover:border-indigo-300 hover:bg-indigo-50/30 transition-colors">
                                                <div className="flex items-start justify-between">
                                                    <div className="flex-1">
                                                        <h4 className="font-semibold text-gray-900 mb-1">{iteration.name}</h4>
                                                        {iteration.goalDescription && <p className="text-sm text-gray-600 mb-2 line-clamp-2">{iteration.goalDescription}</p>}
                                                        <div className="flex flex-wrap gap-2 text-xs">
                                                            {iteration.priority && <span className={`px-2 py-1 rounded-full font-medium ${iteration.priority === 'Critical' ? 'bg-red-100 text-red-700' : iteration.priority === 'High' ? 'bg-orange-100 text-orange-700' : iteration.priority === 'Medium' ? 'bg-blue-100 text-blue-700' : 'bg-gray-100 text-gray-700'}`}>{iteration.priority}</span>}
                                                            {iteration.status != null && iteration.status !== '' && <StatusBadge status={normalizeIterationStatus(iteration.status)} size="xs" />}
                                                            {iteration.startDate && iteration.endDate && <span className="px-2 py-1 bg-gray-100 text-gray-700 rounded-full">{new Date(iteration.startDate).toLocaleDateString()} - {new Date(iteration.endDate).toLocaleDateString()}</span>}
                                                        </div>
                                                    </div>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        )
                    )}
                </>
            )}
        </>
    );

    const featureDropdownPortal = isFeatureDropdownOpen && featureDropdownRect && typeof document !== 'undefined' && document.body
        ? createPortal(
            <div
                ref={featurePortalRef}
                className="z-[9999] bg-white border border-gray-200 rounded-lg shadow-xl max-h-80 flex flex-col"
                style={{
                    position: 'fixed',
                    top: featureDropdownRect.top + 4,
                    left: featureDropdownRect.left,
                    width: featureDropdownRect.width,
                    minWidth: 280
                }}
            >
                <div className="p-2 border-b border-gray-100">
                    <input
                        type="text"
                        value={featureSearchTerm}
                        onChange={(e) => setFeatureSearchTerm(e.target.value)}
                        placeholder={t('requirement.form.involvedFeatures.search') || '搜索功能...'}
                        className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-none"
                    />
                </div>
                <div className="overflow-y-auto py-1 flex-1 min-h-0">
                    {(() => {
                        const term = (featureSearchTerm || '').trim().toLowerCase();
                        const filtered = term
                            ? allFeatures.filter(
                                  (f) =>
                                      (f.feature_name || '').toLowerCase().includes(term) ||
                                      (f.page_menu || '').toLowerCase().includes(term)
                              )
                            : allFeatures;
                        const byLine = new Map<string, typeof allFeatures>();
                        filtered.forEach((f) => {
                            const lineId = f.product_line_id || '';
                            if (!byLine.has(lineId)) byLine.set(lineId, []);
                            byLine.get(lineId)!.push(f);
                        });
                        return Array.from(byLine.entries()).map(([lineId, features]) => {
                            const line = productLines.find((p: any) => String(p.id) === String(lineId));
                            return (
                                <div key={lineId} className="border-b last:border-b-0 border-gray-100">
                                    <div className="px-3 py-2 text-xs font-semibold text-gray-500 bg-gray-50">
                                        {line?.name || lineId}
                                    </div>
                                    {features.map((feature) => {
                                        const checked = formData.featureIds.includes(feature.id);
                                        return (
                                            <button
                                                key={feature.id}
                                                type="button"
                                                onClick={() =>
                                                    setFormData((prev) => ({
                                                        ...prev,
                                                        featureIds: checked ? prev.featureIds.filter((id) => id !== feature.id) : [...prev.featureIds, feature.id]
                                                    }))
                                                }
                                                className={`w-full text-left px-3 py-2.5 flex items-start gap-2 transition-colors ${checked ? 'bg-indigo-50 text-indigo-700' : 'hover:bg-gray-50 text-gray-700'}`}
                                            >
                                                <span className={`mt-0.5 w-4 h-4 rounded border flex items-center justify-center flex-shrink-0 ${checked ? 'border-indigo-600 bg-indigo-600' : 'border-gray-300 bg-white'}`}>
                                                    {checked && <Check size={12} className="text-white" />}
                                                </span>
                                                <div className="min-w-0">
                                                    <div className="text-sm font-medium truncate">{feature.feature_name || String(feature.id)}</div>
                                                    {feature.page_menu && <div className="text-xs text-gray-500 truncate">{feature.page_menu}</div>}
                                                </div>
                                            </button>
                                        );
                                    })}
                                </div>
                            );
                        });
                    })()}
                </div>
            </div>,
            document.body
        )
        : null;

    if (embedInPanel) {
        const tabsBlock = requirementId ? (
            <div className="flex gap-6 text-sm font-medium overflow-x-auto mt-4">
                <button onClick={() => setActiveTab('OVERVIEW')} className={`pb-2 border-b-2 transition-colors flex items-center gap-2 whitespace-nowrap ${activeTab === 'OVERVIEW' ? 'border-white text-white' : 'border-transparent text-blue-100 hover:text-white'}`}>
                    <Layout size={16} />
                    {t('project.drawer.tab.overview') || 'Overview'}
                </button>
                <button onClick={() => setActiveTab('DESCRIPTION')} className={`pb-2 border-b-2 transition-colors flex items-center gap-2 whitespace-nowrap ${activeTab === 'DESCRIPTION' ? 'border-white text-white' : 'border-transparent text-blue-100 hover:text-white'}`}>
                    <AlignLeft size={16} />
                    {t('requirement.form.description') || 'Description'}
                </button>
                <button onClick={() => setActiveTab('ITERATIONS')} className={`pb-2 border-b-2 transition-colors flex items-center gap-2 whitespace-nowrap ${activeTab === 'ITERATIONS' ? 'border-white text-white' : 'border-transparent text-blue-100 hover:text-white'}`}>
                    <Rocket size={16} />
                    {t('requirement.drawer.tab.iterations')}
                    {iterations.length > 0 && (
                        <span className="px-1.5 py-0.5 text-xs rounded-full bg-white/20 text-white">
                            {iterations.length}
                        </span>
                    )}
                </button>
            </div>
        ) : null;

        return (
            <div className="flex flex-col flex-1 min-h-0 bg-white">
                <div className="flex-shrink-0 px-6 pt-0 pb-4 bg-gradient-to-r from-blue-600 to-blue-700 text-white">
                    {tabsBlock}
                </div>
                <div className={`flex-1 overflow-y-auto bg-gray-50`}>
                    {contentBody}
                </div>
                <div className="flex-shrink-0 bg-gray-50 border-t border-gray-200 p-6 flex gap-3 justify-between">
                    <div>
                        {requirementId && (
                            <button
                                onClick={handleDelete}
                                disabled={saving || deleting}
                                className="px-6 py-2 bg-red-50 text-red-700 border border-red-200 rounded-lg hover:bg-red-100 transition-colors font-medium flex items-center gap-2 disabled:opacity-50"
                            >
                                {deleting ? (
                                    <>
                                        <Loader2 className="animate-spin" size={18} />
                                        {t('common.deleting')}
                                    </>
                                ) : (
                                    <>
                                        <Trash2 size={18} />
                                        {t('requirement.delete')}
                                    </>
                                )}
                            </button>
                        )}
                    </div>
                    <div className="flex gap-3 items-center">
                        {saving && (
                            <span className="text-sm text-gray-500 flex items-center gap-1">
                                <Loader2 className="animate-spin" size={14} />
                                {t('common.saving')}
                            </span>
                        )}
                        <button
                            onClick={() => onCancelEdit?.()}
                            disabled={saving || deleting}
                            className="px-6 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition-colors font-medium disabled:opacity-50"
                        >
                            {t('requirement.done') || t('common.done') || 'Done'}
                        </button>
                    </div>
                </div>
                {featureDropdownPortal}
                <ConfirmDialog {...dialogConfig} onCancel={closeDialog} />
            </div>
        );
    }

    return (
        <>
            <StandardDrawer
                isOpen={isOpen}
                onClose={onClose}
                widthClass="w-full md:w-[750px]"
                title={isReadOnlyMode
                    ? viewRequirementTitle
                    : (requirementId ? t('requirement.editRequirement') : t('requirement.newRequirement'))}
                headerIcon={<FolderKanban size={22} />}
                headerTabItems={standaloneTabItems.length > 0 ? standaloneTabItems : undefined}
                footerDeleteAction={standaloneFooterDelete}
                footerRightActions={standaloneFooterRight}
            >
                {contentBody}
            </StandardDrawer>
            {featureDropdownPortal}
            <ConfirmDialog {...dialogConfig} onCancel={closeDialog} />
        </>
    );
};

export default ProductRequirementDrawer;
