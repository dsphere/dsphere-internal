import React, { useState, useRef, useMemo } from 'react';
import { FileText, Calendar, Building2, Target, Users } from 'lucide-react';
import { ProductIteration, Customer, ProductLine } from '../../../types';
import { useLanguage } from '../../../contexts/useLanguage';
import RichTextEditor from '../../uicontrols/RichTextEditor';
import ProductLineMultiSelect from '../../uicontrols/ProductLineMultiSelect';
import DatePicker from '../../uicontrols/DatePicker';
import MemberMultiSelect from '../../uicontrols/MemberMultiSelect';
import MemberSingleSelect from '../../uicontrols/MemberSingleSelect';
import CustomerMultiSelect from '../../uicontrols/CustomerMultiSelect';
import type { Member } from '../../uicontrols/MemberMultiSelect';
import { api } from '../../../services/api';
import { useDialog } from '../../../hooks/useDialog';
import ConfirmDialog from '../../uicontrols/ConfirmDialog';
import {
    ITERATION_STATUS_VALUES,
    type IterationStatus,
    mapLegacyIterationStatus,
} from './iterationEditFormStatus';

export interface IterationFormData {
    name: string;
    productLineIds: string[];
    requirementIds: string[];
    priority: 'Low' | 'Medium' | 'High' | 'Critical';
    status: IterationStatus;
    bugfixOnly: boolean;
    customerRequirements: string;
    customerIds: string[];
    startDate: string;
    endDate: string;
    ownerId: string | null;
    memberIds: string[];
    goalDescription: string;
}

export function getEmptyIterationFormData(): IterationFormData {
    return {
        name: '',
        productLineIds: [],
        requirementIds: [],
        priority: 'Medium',
        status: 'NotStarted',
        bugfixOnly: false,
        customerRequirements: '',
        customerIds: [],
        startDate: '',
        endDate: '',
        ownerId: null,
        memberIds: [],
        goalDescription: ''
    };
}

export function iterationToFormData(iteration: ProductIteration | null): IterationFormData {
    if (!iteration) return getEmptyIterationFormData();
    const nameWithoutPrefix = iteration.name?.replace(/^(Iteration|迭代)\s*[-–—]\s*/i, '') || '';
    return {
        name: nameWithoutPrefix,
        productLineIds: Array.isArray(iteration.productLineIds) ? [...iteration.productLineIds] : [],
        requirementIds: Array.isArray(iteration.requirementIds) ? [...iteration.requirementIds] : [],
        priority: (iteration.priority as IterationFormData['priority']) || 'Medium',
        status: mapLegacyIterationStatus(iteration.status) || 'NotStarted',
        bugfixOnly: iteration.bugfixOnly || false,
        customerRequirements: iteration.customerRequirements || '',
        customerIds: (iteration.customerIds || []).map((id) => String(id)),
        startDate: iteration.startDate || '',
        endDate: iteration.endDate || '',
        ownerId: iteration.ownerId ? String(iteration.ownerId) : null,
        memberIds: (iteration.memberIds || []).map((id) => String(id)),
        goalDescription: iteration.goalDescription || ''
    };
}

export interface IterationEditFormProps {
    formData: IterationFormData;
    setFormData: React.Dispatch<React.SetStateAction<IterationFormData>>;
    customers: Customer[];
    productLines: ProductLine[];
    members: Member[];
    /** Snapshot when edit session started; used for product-line change vs requirementIds logic */
    initialProductLineIdsRef: React.MutableRefObject<string[]>;
    /** 目录中暂无、但迭代已保存的客户（用于编辑态回显） */
    extraCustomersForSelect?: Array<{ id: string; companyName: string; shortName?: string; logo?: string }>;
    isExistingIteration: boolean;
    onSave: (data: Partial<ProductIteration>) => Promise<void>;
    /** Called after successful save (e.g. drawer onClose) */
    onSaveSuccess?: () => void;
    layout?: 'drawer' | 'embedded';
    formClassName?: string;
    /** When true, render fields without wrapping <form> (drawer uses footer buttons + ref.submit) */
    omitFormTag?: boolean;
    /** Drawer footer: disable Save from child saving / validation */
    onMetaChange?: (meta: { isSaving: boolean; canSubmit: boolean }) => void;
}

export type IterationEditFormSubmitHandle = { submit: () => Promise<void> };

const IterationEditForm = React.forwardRef<IterationEditFormSubmitHandle, IterationEditFormProps>(
    (
        {
            formData,
            setFormData,
            customers,
            productLines,
            members,
            initialProductLineIdsRef,
            extraCustomersForSelect = [],
            isExistingIteration,
            onSave,
            onSaveSuccess,
            layout = 'drawer',
            formClassName = '',
            omitFormTag = false,
            onMetaChange
        },
        ref
    ) => {
        const { t } = useLanguage();
        const { showWarning, showDialog, dialogConfig, closeDialog } = useDialog();
        const [isSaving, setIsSaving] = useState(false);

        const customersForMultiSelect = useMemo(() => {
            const byId = new Map<string, { id: string; name?: string; companyName?: string; logo?: string }>();
            for (const c of customers) {
                byId.set(String(c.id), {
                    id: String(c.id),
                    name: c.shortName || undefined,
                    companyName: c.companyName,
                    logo: c.logo
                });
            }
            for (const ex of extraCustomersForSelect) {
                const id = String(ex.id);
                if (!byId.has(id)) {
                    byId.set(id, {
                        id,
                        name: ex.shortName,
                        companyName: ex.companyName || id,
                        logo: ex.logo
                    });
                }
            }
            return Array.from(byId.values());
        }, [customers, extraCustomersForSelect]);
        const pendingSaveRef = useRef<{ requirementIdsToSave: string[] } | null>(null);

        const performSave = async (requirementIds: string[]) => {
            setIsSaving(true);
            try {
                const customerNames = (formData.customerIds || [])
                    .map((id) => {
                        const c = customers.find((x) => String(x.id) === String(id));
                        return (c?.shortName || c?.companyName || '').trim();
                    })
                    .filter(Boolean);
                const memberNames = (formData.memberIds || [])
                    .map((id) => members.find((m) => String(m.id) === String(id))?.name || '')
                    .filter(Boolean);
                const ownerName = formData.ownerId
                    ? members.find((m) => String(m.id) === String(formData.ownerId))?.name || ''
                    : '';
                const fullName = `${t('iteration.form.prefix')} ${formData.name.trim()}`;
                await onSave({
                    ...formData,
                    name: fullName,
                    requirementIds,
                    customerNames,
                    memberNames,
                    ownerId: formData.ownerId || null,
                    ownerName: ownerName || null
                });
                onSaveSuccess?.();
            } catch (error) {
                console.error('Failed to save iteration', error);
            } finally {
                setIsSaving(false);
                pendingSaveRef.current = null;
            }
        };

        const handleSubmit = async (e?: React.FormEvent) => {
            e?.preventDefault();
            if (!formData.name.trim()) return;
            if (formData.productLineIds.length === 0) {
                showWarning(t('iteration.form.productLinesPlaceholder'));
                return;
            }
            const requirementIds = formData.requirementIds || [];

            if (isExistingIteration) {
                const initialPl = initialProductLineIdsRef.current.map(String).sort().join(',');
                const currentPl = (formData.productLineIds || []).map(String).sort().join(',');
                const productLinesChanged = initialPl !== currentPl;
                if (productLinesChanged && requirementIds.length > 0) {
                    const lineIdSet = new Set((formData.productLineIds || []).map(String));
                    const productRequirements = await api.getProductRequirements({ ids: requirementIds }).catch(() => []);
                    const allowedIds = new Set(
                        (productRequirements || [])
                            .filter((req: { productLineIds?: (string | number)[] }) =>
                                req.productLineIds?.some((lid: string | number) => lineIdSet.has(String(lid)))
                            )
                            .map((req: { id: string | number }) => String(req.id))
                    );
                    const toRemove = requirementIds.filter((id) => !allowedIds.has(String(id)));
                    if (toRemove.length > 0) {
                        const kept = requirementIds.filter((id) => allowedIds.has(String(id)));
                        const message = (t('iteration.confirmProductLineChange.message') || '').replace(
                            '{count}',
                            String(toRemove.length)
                        );
                        pendingSaveRef.current = { requirementIdsToSave: kept };
                        showDialog(
                            t('iteration.confirmProductLineChange.title') || '确认变更产品线',
                            message,
                            'warning',
                            () => {
                                closeDialog();
                                if (pendingSaveRef.current) {
                                    void performSave(pendingSaveRef.current.requirementIdsToSave);
                                }
                            },
                            t('common.confirm') || '确认'
                        );
                        return;
                    }
                }
            }

            void performSave(requirementIds);
        };

        React.useImperativeHandle(ref, () => ({
            submit: () => handleSubmit()
        }));

        const canSubmit = Boolean(formData.name.trim() && formData.productLineIds.length > 0);
        React.useEffect(() => {
            onMetaChange?.({ isSaving, canSubmit });
        }, [isSaving, canSubmit, onMetaChange]);

        const inner = (
            <>
                {/* Basic Info Section */}
                <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4 mb-4">
                    <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-4">
                        <Target size={16} /> {t('iteration.form.section.basicInfo') || 'Basic Information'}
                    </h3>
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">
                            {t('iteration.form.name')} <span className="text-red-500">*</span>
                        </label>
                        <div className="relative">
                            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500 font-medium pointer-events-none">
                                {t('iteration.form.prefix')}
                            </span>
                            <input
                                type="text"
                                value={formData.name}
                                onChange={(e) => setFormData((prev) => ({ ...prev, name: e.target.value }))}
                                className="w-full pl-[85px] pr-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                                placeholder={t('iteration.form.namePlaceholder')}
                            />
                        </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div>
                            <label className="block text-sm font-medium text-gray-700 mb-2">
                                {t('iteration.form.productLines')} <span className="text-red-500">*</span>
                            </label>
                            <ProductLineMultiSelect
                                productLines={productLines}
                                selectedIds={formData.productLineIds}
                                onChange={(ids) => setFormData((prev) => ({ ...prev, productLineIds: ids }))}
                                showLabel={false}
                                placeholder={t('iteration.form.productLinesPlaceholder')}
                            />
                        </div>
                        <div>
                            <label className="block text-sm font-medium text-gray-700 mb-2">{t('iteration.form.status')}</label>
                            <select
                                value={formData.status}
                                onChange={(e) =>
                                    setFormData((prev) => ({ ...prev, status: e.target.value as IterationStatus }))
                                }
                                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                            >
                                {ITERATION_STATUS_VALUES.map((value) => (
                                    <option key={value} value={value}>
                                        {t(`iteration.status.${value.charAt(0).toLowerCase() + value.slice(1)}`)}
                                    </option>
                                ))}
                            </select>
                        </div>
                    </div>

                    {isExistingIteration ? (
                        <div className="flex items-center gap-4">
                            <label className="flex items-center gap-2 text-sm text-gray-600 cursor-pointer select-none">
                                <input
                                    type="checkbox"
                                    checked={formData.bugfixOnly}
                                    onChange={(e) => setFormData((prev) => ({ ...prev, bugfixOnly: e.target.checked }))}
                                    className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                                />
                                {t('iteration.form.bugfixOnly')}
                            </label>
                        </div>
                    ) : null}
                </div>

                {/* Dates Section */}
                <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4 mb-4">
                    <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-4">
                        <Calendar size={16} /> {t('iteration.form.section.datesOwner') || 'Dates & Owner'}
                    </h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div>
                            <label className="block text-sm font-medium text-gray-700 mb-2">
                                <Calendar size={14} className="inline mr-1" />
                                {t('iteration.form.startDate')}
                            </label>
                            <DatePicker
                                value={formData.startDate}
                                onChange={(value) => setFormData((prev) => ({ ...prev, startDate: value || '' }))}
                                placeholder="YYYY-MM-DD"
                            />
                        </div>
                        <div>
                            <label className="block text-sm font-medium text-gray-700 mb-2">
                                <Calendar size={14} className="inline mr-1" />
                                {t('iteration.form.endDate')}
                            </label>
                            <DatePicker
                                value={formData.endDate}
                                onChange={(value) => setFormData((prev) => ({ ...prev, endDate: value || '' }))}
                                placeholder="YYYY-MM-DD"
                            />
                        </div>
                    </div>

                    <div>
                        <MemberSingleSelect
                            members={members}
                            selectedId={formData.ownerId}
                            onChange={(id) => setFormData((prev) => ({ ...prev, ownerId: id != null ? String(id) : null }))}
                            label={t('iteration.form.owner')}
                            placeholder={t('iteration.form.ownerPlaceholder')}
                            allowClear
                        />
                    </div>
                </div>

                {/* Team Members Section */}
                <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4 mb-4">
                    <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-4">
                        <Users size={16} /> {t('iteration.form.section.teamMembers') || 'Team Members'}
                    </h3>
                    <div>
                        <MemberMultiSelect
                            members={members}
                            selectedIds={formData.memberIds}
                            onChange={(ids) => setFormData((prev) => ({ ...prev, memberIds: ids.map((id) => String(id)) }))}
                            label={t('iteration.form.members')}
                            placeholder={t('iteration.form.membersPlaceholder')}
                        />
                    </div>
                </div>

                {/* Customer Section */}
                <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4 mb-4">
                    <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-4">
                        <Building2 size={16} /> {t('iteration.form.section.customers') || 'Related Customers'}
                    </h3>
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">
                            <Building2 size={14} className="inline mr-1" />
                            {t('iteration.form.relatedCustomers')}
                        </label>
                        <CustomerMultiSelect
                            customers={customersForMultiSelect}
                            selectedIds={(formData.customerIds || []).map(String)}
                            onChange={(ids) => setFormData((prev) => ({ ...prev, customerIds: ids.map((id) => String(id)) }))}
                            placeholder={t('iteration.form.relatedCustomersPlaceholder')}
                        />
                    </div>
                </div>

                {/* Description Section */}
                <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
                    <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-4">
                        <FileText size={16} /> {t('iteration.form.section.description') || 'Description'}
                    </h3>
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">
                            <FileText size={14} className="inline mr-1" />
                            {t('iteration.form.customerRequirements')}
                        </label>
                        <RichTextEditor
                            value={formData.customerRequirements}
                            onChange={(html) => setFormData((prev) => ({ ...prev, customerRequirements: html }))}
                            placeholder={t('iteration.form.customerRequirementsPlaceholder')}
                            className="min-h-[150px]"
                        />
                        <p className="text-xs text-gray-500 mt-1">{t('iteration.form.customerRequirementsHint')}</p>
                    </div>

                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">
                            <FileText size={14} className="inline mr-1" />
                            {t('iteration.form.goal')}
                        </label>
                        <RichTextEditor
                            value={formData.goalDescription}
                            onChange={(html) => setFormData((prev) => ({ ...prev, goalDescription: html }))}
                            placeholder={t('iteration.form.goalPlaceholder')}
                            className="min-h-[200px]"
                        />
                        <p className="text-xs text-gray-500 mt-1">{t('iteration.form.goalHint')}</p>
                    </div>
                </div>
            </>
        );

        const spaceClass = layout === 'embedded' ? 'space-y-6' : 'space-y-6';
        const combinedClass = `${spaceClass} ${formClassName}`.trim();
        const isDrawerLayout = layout === 'drawer';

        return (
            <>
                {omitFormTag ? (
                    isDrawerLayout ? (
                        <div className="p-6">{inner}</div>
                    ) : (
                        <div className={combinedClass}>{inner}</div>
                    )
                ) : (
                    <form onSubmit={handleSubmit} className={isDrawerLayout ? 'p-6' : combinedClass}>{inner}</form>
                )}
                <ConfirmDialog
                    {...dialogConfig}
                    onCancel={closeDialog}
                    cancelText={t('common.cancel')}
                    confirmText={t('common.confirm')}
                />
            </>
        );
    }
);

IterationEditForm.displayName = 'IterationEditForm';

export default IterationEditForm;
