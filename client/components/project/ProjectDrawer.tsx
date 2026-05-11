
import React, { useState, useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Project, Customer, SalesMember, ProductLine, Contact, CustomerDirectoryMember } from '../../types';
import { Save, FolderKanban, Edit2, History, FileText, Trash2, Users } from 'lucide-react';
import { useLanguage } from '../../contexts/useLanguage';
import { useAuth } from '../../contexts/useAuth';
import { api } from '../../services/api';
import DatePicker from '../uicontrols/DatePicker';
import ProjectDrawerHistory from './ProjectDrawerHistory';
import MemberMultiSelect from '../uicontrols/MemberMultiSelect';
import MemberSingleSelect from '../uicontrols/MemberSingleSelect';
import CustomerSelect from '../uicontrols/CustomerSelect';
import ProductLineMultiSelect from '../uicontrols/ProductLineMultiSelect';
import CustomerDetailContacts from '../customer/CustomerDetailContacts';

import StandardDrawer from '../uicontrols/StandardDrawer';
import ConfirmDialog from '../uicontrols/ConfirmDialog';
import { useDialog } from '../../hooks/useDialog';
import { hasApiPermission } from '../../utils/accessControl';
import { LOGGED_IN_USER_ROLE_NAME } from '../../constants/permissions';

interface ProjectDrawerProps {
    isOpen: boolean;
    onClose: () => void;
    initialProject: Project | null;
    onSave: (project: Partial<Project>) => Promise<void>;
    onDelete: (id: string) => Promise<void>;
    isSaving: boolean;
    initialTab?: 'OVERVIEW' | 'HISTORY' | 'CONTACTS'; // Prop to control initial tab

}

const PROJECT_STATUSES = ['Planning', 'In Progress', 'Completed', 'On Hold'];
const SALES_PHASE_OPTIONS = ['Initiating', 'Initiated', 'Quoting', 'Contracted', 'Cancelled'];
const DELIVERY_STATUS_OPTIONS = ['Not Started', 'Delivering', 'Completed', 'On Hold'];

const mapDirectoryMembersToSalesMembers = (members: CustomerDirectoryMember[]): SalesMember[] =>
    members.map((member) => ({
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

const ProjectDrawer: React.FC<ProjectDrawerProps> = ({
    isOpen,
    onClose,
    initialProject,
    onSave,
    onDelete,
    isSaving,
    initialTab = 'OVERVIEW'
}) => {
    const { t } = useLanguage();
    const { user } = useAuth();
    const canEditAllProjects = hasApiPermission(user, 'PROJECTS', 'EDIT');
    const { dialogConfig, showDialog, showError, showWarning, closeDialog } = useDialog();
    const [searchParams, setSearchParams] = useSearchParams();
    
    const urlTab = searchParams.get('drawerTab') as 'OVERVIEW' | 'HISTORY' | 'CONTACTS' | null;
    const isNewProject = !initialProject;
    const activeTab = isNewProject ? 'OVERVIEW' : (urlTab || initialTab || 'OVERVIEW');

    const setActiveTab = (tab: 'OVERVIEW' | 'HISTORY' | 'CONTACTS') => {
        setSearchParams(prev => {
            const newParams = new URLSearchParams(prev);
            newParams.set('drawerTab', tab);
            return newParams;
        }, { replace: true });
    };

    const lastSyncedProjectIdRef = useRef<string | null>(null);
    const [formData, setFormData] = useState<Partial<Project>>({});
    const [customers, setCustomers] = useState<Customer[]>([]);
    const [members, setMembers] = useState<SalesMember[]>([]);
    const [productLines, setProductLines] = useState<ProductLine[]>([]);
    const [customerContacts, setCustomerContacts] = useState<Contact[]>([]);
    const [isEditMode, setIsEditMode] = useState(false);
    const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
    const isInvolvedMember = !!initialProject && !!user?.id && (initialProject.members || []).includes(user.id);
    const canEditProject = canEditAllProjects || isInvolvedMember;
    const forcedReadOnly = !canEditProject && !!initialProject;

    // Verification State
    const [showVerification, setShowVerification] = useState(false);
    const [verificationCode, setVerificationCode] = useState('');
    const [isVerifying, setIsVerifying] = useState(false);

    useEffect(() => {
        if (!isOpen) {
            lastSyncedProjectIdRef.current = null;
            return;
        }
        loadData();
        const incomingId = initialProject?.id ?? null;
        const sameProjectAlreadySynced = incomingId !== null && lastSyncedProjectIdRef.current === incomingId;
        if (sameProjectAlreadySynced) return;

        if (initialProject) {
            setFormData(initialProject);
            setIsEditMode(false);
            lastSyncedProjectIdRef.current = initialProject.id;
        } else {
            setFormData({
                name: '',
                description: '',
                startDate: '',
                endDate: '',
                status: 'Planning',
                salesPhase: 'Initiating',
                deliveryStatus: 'Not Started',
                members: [],
                ownerId: undefined
            });
            setIsEditMode(forcedReadOnly ? false : true);
            lastSyncedProjectIdRef.current = null;
        }
    }, [isOpen, initialProject, initialTab, forcedReadOnly]);

    const loadData = async () => {
        try {
            const [customerData, memberData, productLineData] = await Promise.all([
                api.getCustomers(),
                api.getCustomerDirectoryMembers(),
                api.getProductLines()
            ]);
            setCustomers(customerData);
            setMembers(mapDirectoryMembersToSalesMembers(memberData || []));
            setProductLines(productLineData);
        } catch (e) {
            console.error("Failed to load drawer data", e);
        }
    };

    useEffect(() => {
        const loadContacts = async () => {
            const customerId = formData.customerId || initialProject?.customerId;
            if (!isOpen || !customerId) {
                setCustomerContacts([]);
                return;
            }
            try {
                const customer = await api.getCustomerById(customerId, { view: 'sales_project_detail' });
                setCustomerContacts(customer?.contacts || []);
            } catch (e) {
                console.error('Failed to load customer contacts in project drawer', e);
                setCustomerContacts([]);
            }
        };
        loadContacts();
    }, [isOpen, formData.customerId, initialProject?.customerId]);

    const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
        const { name, value } = e.target;
        setFormData(prev => ({ ...prev, [name]: value }));
    };

    const handleMembersChange = (memberIds: string[]) => {
        setFormData(prev => ({ ...prev, members: memberIds }));
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!formData.customerId || !formData.name) {
            showWarning(t('project.drawer.alert.required'));
            return;
        }
        if (!formData.productLineIds || formData.productLineIds.length === 0) {
            showWarning(t('project.drawer.alert.productLineRequired'));
            return;
        }
        await onSave(formData);
    };



    const handleCancelEdit = () => {
        if (initialProject) {
            setFormData(initialProject);
            setIsEditMode(false);
        } else {
            onClose();
        }
    };

    const confirmDelete = async () => {
        if (initialProject?.id) {
            await onDelete(initialProject.id);
        }
        setShowDeleteConfirm(false);
    };

    const handleSendCode = async () => {
        if (!user?.email) {
            showError('User email not found');
            return;
        }
        try {
            await api.sendActionCode(user.email, `项目删除 / Project Deletion: ${initialProject?.name}`);
            showDialog('Code Sent', `A verification code has been sent to ${user.email}`, 'info');
        } catch (e) {
            showError('Failed to send verification code');
        }
    };

    const handleVerifyAndDelete = async () => {
        if (!verificationCode || !user?.email || !initialProject) return;
        setIsVerifying(true);
        try {
            await api.verifyActionCode(user.email, verificationCode);
            await onDelete(initialProject.id);
            setShowVerification(false);
            onClose(); // Close drawer after delete
        } catch (e) {
            console.error(e);
            showError('Invalid verification code or deletion failed');
        } finally {
            setIsVerifying(false);
        }
    };

    const isDisabled = forcedReadOnly || (!isEditMode && !!initialProject);
    const coveredRoles = (formData.coveredStakeholderRoles || initialProject?.coveredStakeholderRoles || []) as string[];
    const missingRoles = (formData.missingStakeholderRoles || initialProject?.missingStakeholderRoles || []) as string[];

    const drawerTitle = initialProject
        ? (isEditMode ? t('project.drawer.title.edit') : initialProject.name)
        : t('project.drawer.title.new');
    const drawerSubtitle = initialProject?.id ? `ID: ${initialProject.id}` : undefined;

    const submitProjectForm = () => {
        const form = document.getElementById('project-form') as HTMLFormElement | null;
        form?.requestSubmit();
    };

    const showOverviewFooter = activeTab === 'OVERVIEW' && !forcedReadOnly;

    return (
        <>
            <StandardDrawer
                isOpen={isOpen}
                onClose={onClose}
                title={drawerTitle}
                subtitle={drawerSubtitle}
                widthClass="MiddleDrawerWidth"
                headerIcon={<FolderKanban size={22} />}
                headerActions={
                    !forcedReadOnly && !isEditMode && initialProject && activeTab === 'OVERVIEW' ? (
                        <button
                            type="button"
                            onClick={() => setIsEditMode(true)}
                            className="flex items-center gap-2 px-4 py-2 bg-white/10 hover:bg-white/20 text-white border border-white/30 rounded-lg transition-colors text-sm font-medium shadow-sm"
                        >
                            <Edit2 size={16} /> {t('common.edit')}
                        </button>
                    ) : null
                }
                headerTabItems={
                    !isNewProject
                        ? [
                            {
                                id: 'OVERVIEW',
                                label: t('project.drawer.tab.overview'),
                                icon: <FileText size={16} />,
                                isActive: activeTab === 'OVERVIEW',
                                onClick: () => setActiveTab('OVERVIEW')
                            },
                            {
                                id: 'HISTORY',
                                label: t('project.drawer.tab.history'),
                                icon: <History size={16} />,
                                isActive: activeTab === 'HISTORY',
                                onClick: () => setActiveTab('HISTORY')
                            },
                            {
                                id: 'CONTACTS',
                                label: t('project.drawer.tab.contacts'),
                                icon: <Users size={16} />,
                                isActive: activeTab === 'CONTACTS',
                                onClick: () => setActiveTab('CONTACTS')
                            }
                        ]
                        : undefined
                }
                footerDeleteAction={
                    showOverviewFooter && initialProject && isEditMode
                        ? {
                            label: t('common.delete'),
                            onClick: () => setShowVerification(true),
                            icon: <Trash2 size={18} />,
                            variant: 'danger'
                        }
                        : undefined
                }
                footerRightActions={
                    showOverviewFooter
                        ? (
                            isEditMode
                                ? [
                                    {
                                        id: 'cancel',
                                        label: t('common.cancel'),
                                        onClick: handleCancelEdit,
                                        variant: 'secondary' as const
                                    },
                                    {
                                        id: 'save',
                                        label: t('common.save'),
                                        onClick: submitProjectForm,
                                        disabled: isSaving,
                                        icon: isSaving ? (
                                            <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
                                        ) : (
                                            <Save size={18} />
                                        ),
                                        variant: 'primary' as const
                                    }
                                ]
                                : [
                                    {
                                        id: 'close',
                                        label: t('common.close'),
                                        onClick: onClose,
                                        variant: 'secondary' as const
                                    }
                                ]
                        )
                        : undefined
                }
            >
                    {activeTab === 'HISTORY' && initialProject ? (
                        <ProjectDrawerHistory projectId={initialProject.id} />
                    ) : activeTab === 'CONTACTS' ? (
                        <div className="max-w-5xl">
                            <CustomerDetailContacts
                                contacts={customerContacts}
                                members={members}
                                viewMode="list"
                                hideContactInfo={true}
                                hideFollowingMemberColumn={true}
                                onOpenDrawer={() => {}}
                                readOnly={true}
                            />
                        </div>
                    ) : (!isEditMode && !!initialProject && activeTab === 'OVERVIEW') ? (
                        <div className="space-y-6">
                            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
                                <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-4 flex items-center gap-2">
                                    <span className="w-6 h-6 rounded bg-gray-100 text-gray-500 border border-gray-200 flex items-center justify-center shrink-0">
                                        <FileText size={14} />
                                    </span>
                                    <span>{t('project.drawer.tab.overview')}</span>
                                </h3>
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                    <div>
                                        <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{t('table.company')}</div>
                                        <div className="text-sm text-gray-900 mt-1">
                                            {customers.find(c => c.id === formData.customerId)?.companyName || '-'}
                                        </div>
                                    </div>
                                    <div>
                                        <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{t('table.project')}</div>
                                        <div className="text-sm text-gray-900 mt-1">{formData.name || '-'}</div>
                                    </div>
                                    <div>
                                        <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{t('label.salesPhase')}</div>
                                        <div className="text-sm text-gray-900 mt-1">{formData.salesPhase ? t(`salesPhase.${formData.salesPhase}`) : '-'}</div>
                                    </div>
                                    <div>
                                        <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{t('label.deliveryStatus')}</div>
                                        <div className="text-sm text-gray-900 mt-1">{formData.deliveryStatus ? t(`deliveryStatus.${String(formData.deliveryStatus).replace(' ', '')}`) : '-'}</div>
                                    </div>
                                    <div>
                                        <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{t('table.members')}</div>
                                        <div className="text-sm text-gray-900 mt-1">
                                            {(formData.members || []).length > 0
                                                ? (formData.members || [])
                                                    .map(id => members.find(m => m.id === id)?.name || id)
                                                    .join(', ')
                                                : '-'}
                                        </div>
                                    </div>
                                    <div>
                                        <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">
                                            {t('project.drawer.field.owner')}
                                        </div>
                                        <div className="text-sm text-gray-900 mt-1">
                                            {formData.ownerId
                                                ? members.find((m) => m.id === String(formData.ownerId))?.name ||
                                                  formData.ownerId
                                                : '-'}
                                        </div>
                                    </div>
                                    <div>
                                        <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{t('order.form.startDate')}</div>
                                        <div className="text-sm text-gray-900 mt-1">{formData.startDate || '-'}</div>
                                    </div>
                                    <div>
                                        <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{t('order.form.endDate')}</div>
                                        <div className="text-sm text-gray-900 mt-1">{formData.endDate || '-'}</div>
                                    </div>
                                    <div className="md:col-span-2">
                                        <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{t('table.description')}</div>
                                        <div className="text-sm text-gray-900 mt-1 whitespace-pre-wrap">{formData.description || '-'}</div>
                                    </div>
                                    <div className="md:col-span-2">
                                        <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Product Lines</div>
                                        <div className="text-sm text-gray-900 mt-1">
                                            {(formData.productLineIds || []).length > 0
                                                ? (formData.productLineIds || [])
                                                    .map(id => productLines.find(p => p.id === id)?.name || id)
                                                    .join(', ')
                                                : '-'}
                                        </div>
                                    </div>
                                </div>
                            </div>
                            {!isNewProject && (
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                    <div className="bg-white p-5 rounded-xl border border-emerald-200 shadow-sm">
                                        <div className="text-xs font-semibold text-emerald-700 uppercase tracking-wider mb-2">
                                            {t('project.p1.coveredRoles')}
                                        </div>
                                        <div className="text-sm text-emerald-800">
                                            {coveredRoles.length > 0 ? coveredRoles.join(', ') : (t('common.none') || 'None')}
                                        </div>
                                    </div>
                                    <div className="bg-white p-5 rounded-xl border border-rose-200 shadow-sm">
                                        <div className="text-xs font-semibold text-rose-700 uppercase tracking-wider mb-2">
                                            {t('project.p1.missingRoles')}
                                        </div>
                                        <div className="text-sm text-rose-800">
                                            {missingRoles.length > 0 ? missingRoles.join(', ') : (t('common.none') || 'None')}
                                        </div>
                                    </div>
                                </div>
                            )}
                        </div>
                    ) : (
                        <div className="p-6">
                        {/* Drawer Annotation */}
                        <div className="mb-6 p-4 bg-blue-50 border border-blue-200 rounded-xl">
                            <h3 className="text-sm font-semibold text-blue-800 mb-1">
                                {t('project.drawer.annotation.title') || 'What is a Project?'}
                            </h3>
                            <p className="text-sm text-blue-600">
                                {t('project.drawer.annotation.desc') || 'A Project represents a customer engagement. It contains sales phases, delivery status, team members, and can be linked to tickets, R&D tasks, and documents.'}
                            </p>
                        </div>
                        <form id="project-form" onSubmit={handleSubmit} className="space-y-6">

                            {/* Basic Info */}
                            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
                                <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-4">
                                    <FolderKanban size={16} /> {t('project.drawer.section.basicInfo') || 'Basic Information'}
                                </h3>
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                    <div className="col-span-1">
                                        <label className="text-sm font-medium text-gray-700 mb-1 block">{t('table.company')} *</label>
                                        <CustomerSelect
                                            value={formData.customerId || ''}
                                            onChange={(value) => setFormData(prev => ({ ...prev, customerId: value as string }))}
                                            customers={customers}
                                            disabled={isDisabled}
                                            placeholder={t('project.drawer.selectCustomer')}
                                            required
                                        />
                                    </div>

                                    <div className="col-span-1">
                                        <label className="text-sm font-medium text-gray-700 mb-1 block">{t('table.project')} *</label>
                                        <input
                                            name="name"
                                            value={formData.name || ''}
                                            onChange={handleChange}
                                            disabled={isDisabled}
                                            placeholder={t('project.drawer.namePlaceholder')}
                                            className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none disabled:bg-gray-100"
                                        />
                                    </div>
                                </div>

                                {/* Product Lines */}
                                <div>
                                    <ProductLineMultiSelect
                                        productLines={productLines}
                                        selectedIds={formData.productLineIds || []}
                                        onChange={(selectedIds) => setFormData(prev => ({ ...prev, productLineIds: selectedIds }))}
                                        disabled={isDisabled}
                                        label={`${t('productLine.label')} *`}
                                        placeholder="Select product lines..."
                                    />
                                </div>

                                <div>
                                    <label className="text-sm font-medium text-gray-700 mb-1 block">{t('table.description')}</label>
                                    <div className="relative">
                                        <textarea
                                            name="description"
                                            value={formData.description || ''}
                                            onChange={handleChange}
                                            disabled={isDisabled}
                                            rows={3}
                                            className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none resize-none disabled:bg-gray-100"
                                        />
                                    </div>
                                </div>
                            </div>

                            {/* Sales Phase, Delivery Status & Dates */}
                            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
                                <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-4">
                                    <FileText size={16} /> {t('project.drawer.section.salesDelivery') || 'Sales & Delivery'}
                                </h3>
                                <div>
                                    <label className="text-sm font-medium text-gray-700 mb-1 block">{t('label.salesPhase')}</label>
                                    <div className="flex flex-wrap gap-2">
                                        {SALES_PHASE_OPTIONS.map(phase => (
                                            <button
                                                key={phase}
                                                type="button"
                                                disabled={isDisabled}
                                                onClick={() => setFormData(prev => ({ ...prev, salesPhase: phase as any }))}
                                                className={`px-3 py-1.5 rounded-lg text-sm font-medium border transition-colors
                                            ${formData.salesPhase === phase
                                                        ? 'bg-blue-600 text-white border-blue-600'
                                                        : 'bg-white text-gray-600 border-gray-300 hover:bg-gray-50'}`}
                                            >
                                                {t(`salesPhase.${phase}`)}
                                            </button>
                                        ))}
                                    </div>
                                </div>
                                <div>
                                    <label className="text-sm font-medium text-gray-700 mb-1 block">{t('label.deliveryStatus')}</label>
                                    <div className="flex flex-wrap gap-2">
                                        {DELIVERY_STATUS_OPTIONS.map(ds => (
                                            <button
                                                key={ds}
                                                type="button"
                                                disabled={isDisabled}
                                                onClick={() => setFormData(prev => ({ ...prev, deliveryStatus: ds as any }))}
                                                className={`px-3 py-1.5 rounded-lg text-sm font-medium border transition-colors
                                            ${formData.deliveryStatus === ds
                                                        ? 'bg-emerald-600 text-white border-emerald-600'
                                                        : 'bg-white text-gray-600 border-gray-300 hover:bg-gray-50'}`}
                                            >
                                                {t(`deliveryStatus.${ds.replace(' ', '')}`)}
                                            </button>
                                        ))}
                                    </div>
                                </div>

                                <div className="grid grid-cols-2 gap-4">
                                    <div>
                                        <DatePicker
                                            label={t('order.form.startDate')}
                                            value={formData.startDate || ''}
                                            onChange={(val) => setFormData(prev => ({ ...prev, startDate: val }))}
                                            disabled={isDisabled}
                                        />
                                    </div>
                                    <div>
                                        <DatePicker
                                            label={t('order.form.endDate')}
                                            value={formData.endDate || ''}
                                            onChange={(val) => setFormData(prev => ({ ...prev, endDate: val }))}
                                            disabled={isDisabled}
                                        />
                                    </div>
                                </div>
                            </div>

                            {/* Involved Members */}
                            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
                                <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-4">
                                    <Users size={16} /> {t('project.drawer.section.members') || 'Team Members'}
                                </h3>
                                <label className="text-sm font-medium text-gray-700 mb-1 block">{t('table.members')}</label>
                                <MemberMultiSelect
                                    members={members}
                                    selectedIds={formData.members || []}
                                    onChange={handleMembersChange}
                                    disabled={isDisabled}
                                    placeholder={t('project.drawer.selectMembers')}
                                />
                            </div>

                            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
                                <MemberSingleSelect
                                    members={members}
                                    selectedId={formData.ownerId || null}
                                    onChange={(id) =>
                                        setFormData((prev) => ({
                                            ...prev,
                                            ownerId: id != null ? String(id) : null
                                        }))
                                    }
                                    disabled={isDisabled}
                                    allowClear
                                    label={t('project.drawer.field.owner')}
                                    placeholder={t('project.drawer.field.ownerPlaceholder')}
                                />
                            </div>

                            {/* Relations / Risk Snapshot */}
                            {!isNewProject && (
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                    <div className="bg-white p-5 rounded-xl border border-emerald-200 shadow-sm">
                                        <div className="text-xs font-semibold text-emerald-700 uppercase tracking-wider mb-2">
                                            {t('project.p1.coveredRoles')}
                                        </div>
                                        <div className="text-sm text-emerald-800">
                                            {coveredRoles.length > 0 ? coveredRoles.join(', ') : (t('common.none') || 'None')}
                                        </div>
                                    </div>
                                    <div className="bg-white p-5 rounded-xl border border-rose-200 shadow-sm">
                                        <div className="text-xs font-semibold text-rose-700 uppercase tracking-wider mb-2">
                                            {t('project.p1.missingRoles')}
                                        </div>
                                        <div className="text-sm text-rose-800">
                                            {missingRoles.length > 0 ? missingRoles.join(', ') : (t('common.none') || 'None')}
                                        </div>
                                    </div>
                                </div>
                            )}

                        </form>
                        </div>
                    )}
            </StandardDrawer>

            <ConfirmDialog
                isOpen={showDeleteConfirm}
                title={t('dialog.confirmDelete.title')}
                message={t('dialog.confirmDelete.message')}
                onConfirm={confirmDelete}
                onCancel={() => setShowDeleteConfirm(false)}
            />

            {/* Verification Modal */}
            {showVerification && (
                <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4 animate-fade-in">
                    <div className="bg-white rounded-xl shadow-2xl w-full max-w-md overflow-hidden animate-scale-in">
                        <div className="p-6 border-b border-gray-100 bg-red-50">
                            <h3 className="text-lg font-bold text-red-700 flex items-center gap-2">
                                <Trash2 size={20} />
                                Verify Deletion
                            </h3>
                            <p className="text-sm text-red-600 mt-1">
                                This action cannot be undone. Please verify your identity.
                            </p>
                        </div>

                        <div className="p-6 space-y-4">
                            <div className="text-sm text-gray-600">
                                To confirm deletion of project <b>{initialProject?.name}</b>, please enter the verification code sent to <b>{user?.email}</b>.
                            </div>

                            <div className="flex gap-2">
                                <input
                                    type="text"
                                    placeholder="Enter 6-digit code"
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
                                    Send Code
                                </button>
                            </div>
                        </div>

                        <div className="p-6 border-t border-gray-100 bg-gray-50 flex justify-end gap-3">
                            <button
                                type="button"
                                onClick={() => setShowVerification(false)}
                                className="px-4 py-2 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-100 transition-colors font-medium"
                                disabled={isVerifying}
                            >
                                Cancel
                            </button>
                            <button
                                type="button"
                                onClick={handleVerifyAndDelete}
                                disabled={!verificationCode || verificationCode.length !== 6 || isVerifying}
                                className="px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 transition-colors font-medium shadow-sm disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
                            >
                                {isVerifying ? 'Verifying...' : 'Verify & Delete'}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Validation Dialog */}
            <ConfirmDialog {...dialogConfig} onCancel={closeDialog} />
        </>
    );
};

export default ProjectDrawer;
