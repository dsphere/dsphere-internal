import React from 'react';
import { ClipboardList, Save, Trash2, ListChecks, Link2, Info } from 'lucide-react';
import { ProductLine, QATestCase, SalesMember } from '../../../types';
import MemberSingleSelect from '../../uicontrols/MemberSingleSelect';
import ApplicablePhaseMultiSelect from '../../uicontrols/ApplicablePhaseMultiSelect';
import ProductLineMultiSelect from '../../uicontrols/ProductLineMultiSelect';
import ResourceMenuCascadeSelect from '../../uicontrols/ResourceMenuCascadeSelect';
import StandardDrawer from '../../uicontrols/StandardDrawer';
import StandardCombox from '../../uicontrols/StandardCombox';

type TestCaseTypeOption = {
    value: NonNullable<QATestCase['testCaseType']>;
    labelKey: string;
};

type TestCaseDetailDrawerProps = {
    isOpen: boolean;
    onClose: () => void;
    isReadonly: boolean;
    isNew: boolean;
    testCaseId?: string;
    form: Partial<QATestCase>;
    setForm: React.Dispatch<React.SetStateAction<Partial<QATestCase>>>;
    members: SalesMember[];
    testCaseTypeOptions: TestCaseTypeOption[];
    priorityOptions: NonNullable<QATestCase['priority']>[];
    productLines: ProductLine[];
    productLineIds: string[];
    setProductLineIds: React.Dispatch<React.SetStateAction<string[]>>;
    deleting: boolean;
    saving: boolean;
    onDelete: () => void;
    onSave: () => void;
    t: (key: string) => string;
};

const stripCasePrefix = (value: string) => value.replace(/^CASE\s*-\s*/i, '').trim();

const TestCaseDetailDrawer: React.FC<TestCaseDetailDrawerProps> = ({
    isOpen,
    onClose,
    isReadonly,
    isNew,
    testCaseId,
    form,
    setForm,
    members,
    testCaseTypeOptions,
    priorityOptions,
    productLines,
    productLineIds,
    setProductLineIds,
    deleting,
    saving,
    onDelete,
    onSave,
    t
}) => {
    if (isReadonly || !isOpen) return null;
    const tt = (key: string, fallback: string) => {
        const translated = t(key);
        return translated && translated !== key ? translated : fallback;
    };
    const cardTitleClass = 'text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-3';
    const cardTitleIconClass = 'w-6 h-6 rounded bg-gray-100 text-gray-500 border border-gray-200 flex items-center justify-center shrink-0';

    const detailSteps = Array.isArray(form.testSteps) ? form.testSteps : [];
    const testCaseTypeSelectOptions = testCaseTypeOptions.map(({ value, labelKey }) => ({
        value,
        label: tt(labelKey, value),
    }));
    const prioritySelectOptions = priorityOptions.map((priority) => ({
        value: priority,
        label: tt(`qa.option.testCasePriority.${priority.toLowerCase().replace(/\s+/g, '')}`, priority),
    }));
    const addDetailStep = () => {
        setForm((prev) => {
            const current = Array.isArray(prev.testSteps) ? prev.testSteps : [];
            return {
                ...prev,
                testSteps: [
                    ...current,
                    {
                        stepNumber: current.length + 1,
                        stepDescription: '',
                        expectedResult: '',
                        notes: ''
                    }
                ]
            };
        });
    };
    const updateDetailStep = (
        index: number,
        key: 'stepDescription' | 'expectedResult',
        value: string
    ) => {
        setForm((prev) => {
            const current = Array.isArray(prev.testSteps) ? [...prev.testSteps] : [];
            const target = current[index];
            if (!target) return prev;
            current[index] = { ...target, [key]: value };
            return { ...prev, testSteps: current };
        });
    };
    const removeDetailStep = (index: number) => {
        setForm((prev) => {
            const current = Array.isArray(prev.testSteps) ? prev.testSteps : [];
            const nextSteps = current
                .filter((_, idx) => idx !== index)
                .map((step, idx) => ({ ...step, stepNumber: idx + 1 }));
            return { ...prev, testSteps: nextSteps };
        });
    };

    return (
        <StandardDrawer
            isOpen={isOpen}
            onClose={onClose}
            title={t('qa.tab.details')}
            subtitle={isNew ? t('qa.case.new') : `ID: ${testCaseId || ''}`}
            headerIcon={<div className="bg-white/20 p-2 rounded-lg"><ClipboardList size={22} className="text-white" /></div>}
            widthClass="w-full md:w-[900px]"
            footer={(
                <div className="p-6 border-t border-gray-100 bg-gray-50 shrink-0 flex items-center justify-between gap-3">
                    <div>
                        {!isNew ? (
                            <button
                                type="button"
                                onClick={onDelete}
                                disabled={deleting}
                                className="flex items-center gap-2 px-4 py-2 border border-red-200 text-red-600 rounded-lg hover:bg-red-50 transition-colors text-sm font-medium disabled:opacity-60"
                            >
                                <Trash2 size={16} />
                                {t('common.delete')}
                            </button>
                        ) : null}
                    </div>
                    <div className="flex items-center gap-3">
                        <button
                            type="button"
                            onClick={onClose}
                            className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50"
                        >
                            {t('common.cancel')}
                        </button>
                        <button
                            type="button"
                            onClick={onSave}
                            disabled={saving}
                            className="flex items-center gap-2 px-6 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors font-medium shadow-sm disabled:opacity-60"
                        >
                            <Save size={16} />
                            {saving ? `${t('common.saving') || 'Saving...'}` : t('common.save')}
                        </button>
                    </div>
                </div>
            )}
        >
            <div className="flex-1 overflow-y-auto bg-gray-50/50 p-5 space-y-4">
                    {/* Title Card */}
                    <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
                        <h3 className={cardTitleClass}>
                            <span className={cardTitleIconClass}>
                                <Info size={14} />
                            </span>
                            <span>{tt('qa.case.drawer.section.basicInfo', 'Basic Info')}</span>
                        </h3>
                        <div>
                            <label className="block text-sm font-medium text-gray-700 mb-1">
                                {t('qa.field.title')} <span className="text-red-500">*</span>
                            </label>
                            <div className="relative">
                                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500 font-medium pointer-events-none">
                                    CASE -
                                </span>
                                <input
                                    type="text"
                                    value={form.title || ''}
                                    onChange={(e) => setForm((prev) => ({ ...prev, title: stripCasePrefix(e.target.value) }))}
                                    required
                                    className="w-full pl-[66px] pr-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                                />
                            </div>
                        </div>
                    </div>

                    {/* Test Case Type & Applicable Phase Card */}
                    <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
                        <h3 className={cardTitleClass}>
                            <span className={cardTitleIconClass}>
                                <ListChecks size={14} />
                            </span>
                            <span>{tt('qa.case.drawer.section.testTypePhase', 'Test Type & Applicable Phase')}</span>
                        </h3>
                        <div>
                            <StandardCombox
                                options={testCaseTypeSelectOptions}
                                value={form.testCaseType || ''}
                                onChange={(value) => setForm((prev) => ({ ...prev, testCaseType: (String(value || '') || null) as QATestCase['testCaseType'] }))}
                                className="w-full"
                            />
                        </div>
                        <div className="mt-4">
                            <label className="block text-sm font-medium text-gray-700 mb-1">{t('qa.field.applicablePhase')}</label>
                            <ApplicablePhaseMultiSelect
                                options={[
                                    { value: 'Unit Testing Phase', label: t('qa.option.applicablePhase.unit') },
                                    { value: 'Functional Testing Phase', label: t('qa.option.applicablePhase.functional') },
                                    { value: 'Integration Testing Phase', label: t('qa.option.applicablePhase.integration') },
                                    { value: 'System Testing Phase', label: t('qa.option.applicablePhase.system') },
                                    { value: 'Smoke Testing Phase', label: t('qa.option.applicablePhase.smoke') },
                                    { value: 'Version Verification Phase', label: t('qa.option.applicablePhase.versionVerification') }
                                ]}
                                selectedValues={Array.isArray(form.applicablePhase) ? form.applicablePhase : []}
                                onChange={(values) => setForm((prev) => ({ ...prev, applicablePhase: values as QATestCase['applicablePhase'] }))}
                                placeholder={t('qa.field.applicablePhase')}
                            />
                        </div>
                    </div>

                    {/* Status & Preconditions Card */}
                    <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
                        <h3 className={cardTitleClass}>
                            <span className={cardTitleIconClass}>
                                <Info size={14} />
                            </span>
                            <span>{tt('qa.case.drawer.section.statusPreconditions', 'Status & Preconditions')}</span>
                        </h3>
                        <div>
                            <label className="block text-sm font-medium text-gray-700 mb-1">{t('qa.field.caseStatus')}</label>
                            <div className="w-full px-3 py-2 border border-gray-200 rounded-lg bg-gray-50 text-gray-600 text-sm">
                                {t(`qa.caseStatus.${form.caseStatus === 'Normal' ? 'normal' : form.caseStatus === 'Blocked' ? 'blocked' : form.caseStatus === 'Researching' ? 'researching' : 'pendingReview'}`)}
                            </div>
                        </div>
                        <div className="mt-4">
                            <label className="block text-sm font-medium text-gray-700 mb-1">{t('qa.field.preconditions')}</label>
                            <textarea
                                value={form.preconditions || ''}
                                onChange={(e) => setForm((prev) => ({ ...prev, preconditions: e.target.value }))}
                                rows={3}
                                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                            />
                        </div>
                    </div>

                    {/* Created By, Priority, Tags Card */}
                    <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
                        <h3 className={cardTitleClass}>
                            <span className={cardTitleIconClass}>
                                <Info size={14} />
                            </span>
                            <span>{tt('qa.case.drawer.section.ownerPriorityTags', 'Owner, Priority & Tags')}</span>
                        </h3>
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1">{t('qa.detail.createdBy')}</label>
                                <MemberSingleSelect
                                    members={members}
                                    selectedId={form.createdBy || null}
                                    onChange={(selectedId) => setForm((prev) => ({ ...prev, createdBy: selectedId ? String(selectedId) : null }))}
                                    placeholder={t('qa.detail.createdBy')}
                                />
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1">
                                    {t('qa.field.priority')} <span className="text-red-500">*</span>
                                </label>
                                <StandardCombox
                                    options={prioritySelectOptions}
                                    value={form.priority || 'Level 3'}
                                    onChange={(value) => setForm((prev) => ({ ...prev, priority: (String(value || 'Level 3')) as NonNullable<QATestCase['priority']> }))}
                                    className="w-full"
                                />
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1">{t('qa.field.tags')}</label>
                                <input
                                    type="text"
                                    value={(form.tags || []).join(', ')}
                                    onChange={(e) => setForm((prev) => ({
                                        ...prev,
                                        tags: e.target.value.split(',').map((x) => x.trim()).filter(Boolean)
                                    }))}
                                    placeholder={t('qa.field.tags.placeholder')}
                                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                                />
                            </div>
                        </div>
                    </div>

                    {/* Product Line & Module Card */}
                    <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
                        <h3 className={cardTitleClass}>
                            <span className={cardTitleIconClass}>
                                <Link2 size={14} />
                            </span>
                            <span>{tt('qa.case.drawer.section.productModule', 'Product Line & Module')}</span>
                        </h3>
                        <div>
                            <label className="block text-sm font-medium text-gray-700 mb-1">{t('qa.field.productLine')}</label>
                            <ProductLineMultiSelect
                                productLines={productLines}
                                selectedIds={productLineIds}
                                onChange={(ids) => {
                                    const next = Array.isArray(ids) ? ids.map(String) : [];
                                    setProductLineIds(next);
                                    setForm((prev) => ({ ...prev, qaResourceMenuRef: null, qaModuleId: null }));
                                }}
                                selectionMode="single"
                                showLabel={false}
                                placeholder={t('qa.defects.selectProductLine')}
                            />
                        </div>
                        <div className="mt-4">
                            <label className="block text-sm font-medium text-gray-700 mb-1">{t('qa.field.qaModule')}</label>
                            {form.qaModuleId && !form.qaResourceMenuRef ? (
                                <p className="text-xs text-amber-700 mb-2">{t('qa.field.resourceModule.legacyModuleHint')}</p>
                            ) : null}
                            <ResourceMenuCascadeSelect
                                productLineId={productLineIds[0] || null}
                                value={form.qaResourceMenuRef ?? null}
                                onChange={(ref) =>
                                    setForm((prev) => ({
                                        ...prev,
                                        qaResourceMenuRef: ref,
                                        qaModuleId: ref ? null : prev.qaModuleId,
                                    }))
                                }
                                disabled={productLineIds.length === 0 || isReadonly}
                                t={t}
                            />
                        </div>
                    </div>

                    {/* Test Steps Card */}
                    <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
                        <div className="flex items-center justify-between mb-3">
                            <h3 className={cardTitleClass}>
                                <span className={cardTitleIconClass}>
                                    <ListChecks size={14} />
                                </span>
                                <span>{tt('qa.field.testSteps', 'Test Steps')}</span>
                            </h3>
                            <button
                                type="button"
                                onClick={addDetailStep}
                                className="px-3 py-1.5 text-xs border border-gray-300 rounded-lg hover:bg-gray-50 font-medium"
                            >
                                {t('common.add')}
                            </button>
                        </div>
                        <div className="overflow-hidden border border-gray-200 rounded-lg">
                            <table className="w-full table-fixed text-left border-collapse">
                                <colgroup>
                                    <col className="w-14 sm:w-16" />
                                    <col className="w-[42%]" />
                                    <col className="w-[42%]" />
                                    <col className="w-16 sm:w-20" />
                                </colgroup>
                                <thead>
                                    <tr className="bg-gray-50 text-gray-600 text-xs uppercase tracking-wider border-b border-gray-200">
                                        <th className="px-3 py-2 font-medium w-20">{t('qa.field.stepNo')}</th>
                                        <th className="px-3 py-2 font-medium">{t('qa.field.operation')}</th>
                                        <th className="px-3 py-2 font-medium">{t('qa.field.expectedResult')}</th>
                                        <th className="px-2 sm:px-3 py-2 font-medium whitespace-nowrap">{t('common.action')}</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-gray-100">
                                    {detailSteps.length === 0 ? (
                                        <tr>
                                            <td colSpan={4} className="px-3 py-4 text-sm text-gray-500">{t('qa.case.empty')}</td>
                                        </tr>
                                    ) : detailSteps.map((step, index) => (
                                        <tr key={`${index}-${step.stepNumber}`}>
                                            <td className="px-2 sm:px-3 py-2 text-sm text-gray-600 align-top">{step.stepNumber || index + 1}</td>
                                            <td className="px-3 py-2">
                                                <textarea
                                                    value={step.stepDescription || ''}
                                                    onChange={(e) => updateDetailStep(index, 'stepDescription', e.target.value)}
                                                    rows={2}
                                                    placeholder={t('qa.field.operation')}
                                                    className="w-full max-w-full resize-y px-2 py-1 border border-gray-300 rounded text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                                                />
                                            </td>
                                            <td className="px-3 py-2">
                                                <textarea
                                                    value={step.expectedResult || ''}
                                                    onChange={(e) => updateDetailStep(index, 'expectedResult', e.target.value)}
                                                    rows={2}
                                                    placeholder={t('qa.field.expectedResult')}
                                                    className="w-full max-w-full resize-y px-2 py-1 border border-gray-300 rounded text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                                                />
                                            </td>
                                            <td className="px-2 sm:px-3 py-2 align-top">
                                                <button
                                                    type="button"
                                                    onClick={() => removeDetailStep(index)}
                                                    className="inline-flex whitespace-nowrap text-xs text-red-600 hover:text-red-700"
                                                >
                                                    {t('common.delete')}
                                                </button>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                        <div className="mt-3">
                            <label className="block text-sm font-medium text-gray-700 mb-1">{t('qa.field.notes')}</label>
                            <textarea
                                value={form.caseNotes || ''}
                                onChange={(e) => setForm((prev) => ({ ...prev, caseNotes: e.target.value }))}
                                rows={3}
                                placeholder={t('qa.field.notes')}
                                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                            />
                        </div>
                    </div>
            </div>
        </StandardDrawer>
    );
};

export default TestCaseDetailDrawer;
