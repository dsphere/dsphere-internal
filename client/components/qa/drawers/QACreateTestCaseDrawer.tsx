import React, { useEffect, useMemo, useState } from 'react';
import { ClipboardList, Info, Link2, ListChecks } from 'lucide-react';
import { ProductLine, QATestCase, SalesMember } from '../../../types';
import MemberSingleSelect from '../../uicontrols/MemberSingleSelect';
import ApplicablePhaseMultiSelect from '../../uicontrols/ApplicablePhaseMultiSelect';
import ProductLineMultiSelect from '../../uicontrols/ProductLineMultiSelect';
import ResourceMenuCascadeSelect from '../../uicontrols/ResourceMenuCascadeSelect';
import StandardDrawer from '../../uicontrols/StandardDrawer';
import StandardCombox from '../../uicontrols/StandardCombox';

interface QACreateTestCaseDrawerProps {
    isOpen: boolean;
    onClose: () => void;
    t: (key: string) => string;
    createForm: Partial<QATestCase>;
    setCreateForm: React.Dispatch<React.SetStateAction<Partial<QATestCase>>>;
    stripCasePrefix: (value: string) => string;
    members: SalesMember[];
    productLines: ProductLine[];
    addCreateStep: () => void;
    updateCreateStep: (index: number, key: 'stepDescription' | 'expectedResult' | 'notes', value: string) => void;
    removeCreateStep: (index: number) => void;
    handleCreate: () => void;
    creating: boolean;
}

const CASE_STATUS_OPTIONS = [
    { val: 'PendingReview', key: 'pendingReview' },
    { val: 'Normal', key: 'normal' },
    { val: 'Blocked', key: 'blocked' },
    { val: 'Researching', key: 'researching' },
] as const;

const QACreateTestCaseDrawer: React.FC<QACreateTestCaseDrawerProps> = ({
    isOpen,
    onClose,
    t,
    createForm,
    setCreateForm,
    stripCasePrefix,
    members,
    productLines,
    addCreateStep,
    updateCreateStep,
    removeCreateStep,
    handleCreate,
    creating
}) => {
    const tt = (key: string, fallback: string) => {
        const translated = t(key);
        return translated && translated !== key ? translated : fallback;
    };
    const cardTitleClass = 'text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-3';
    const cardTitleIconClass = 'w-6 h-6 rounded bg-gray-100 text-gray-500 border border-gray-200 flex items-center justify-center shrink-0';
    const [productLineIds, setProductLineIds] = useState<string[]>([]);

    useEffect(() => {
        if (isOpen) {
            const plId = String(createForm.productLineId || '').trim();
            setProductLineIds(plId ? [plId] : []);
        }
    }, [isOpen]);

    useEffect(() => {
        setCreateForm((prev) => ({
            ...prev,
            productLineId: productLineIds[0] || null,
        }));
    }, [productLineIds, setCreateForm]);

    const testCaseTypeOptions = [
        { value: 'Unit Testing', labelKey: 'qa.option.testCaseType.unit' },
        { value: 'Interface Testing', labelKey: 'qa.option.testCaseType.interface' },
        { value: 'Functional Testing', labelKey: 'qa.option.testCaseType.functional' },
        { value: 'Performance Testing', labelKey: 'qa.option.testCaseType.performance' },
        { value: 'Security Testing', labelKey: 'qa.option.testCaseType.security' },
        { value: 'Compatibility Testing', labelKey: 'qa.option.testCaseType.compatibility' },
        { value: 'Reliability Testing', labelKey: 'qa.option.testCaseType.reliability' },
        { value: 'Others', labelKey: 'qa.option.testCaseType.others' },
    ] as const;

    const applicablePhaseOptions = [
        { value: 'Unit Testing Phase', labelKey: 'qa.option.applicablePhase.unit' },
        { value: 'Functional Testing Phase', labelKey: 'qa.option.applicablePhase.functional' },
        { value: 'Integration Testing Phase', labelKey: 'qa.option.applicablePhase.integration' },
        { value: 'System Testing Phase', labelKey: 'qa.option.applicablePhase.system' },
        { value: 'Smoke Testing Phase', labelKey: 'qa.option.applicablePhase.smoke' },
        { value: 'Version Verification Phase', labelKey: 'qa.option.applicablePhase.versionVerification' },
    ] as const;
    const priorityOptions: NonNullable<QATestCase['priority']>[] = ['Level 1', 'Level 2', 'Level 3', 'Level 4', 'Level 5'];
    const prioritySelectOptions = priorityOptions.map((priority) => ({
        value: priority,
        label: tt(`qa.option.testCasePriority.${priority.toLowerCase().replace(/\s+/g, '')}`, priority),
    }));
    const testCaseTypeSelectOptions = testCaseTypeOptions.map(({ value, labelKey }) => ({
        value,
        label: tt(labelKey, value),
    }));
    return (
        <StandardDrawer
            isOpen={isOpen}
            onClose={onClose}
            title={t('qa.case.new')}
            subtitle={t('qa.page.subtitle')}
            widthClass="w-full md:w-[900px]"
            headerIcon={<div className="bg-white/20 p-2 rounded-lg"><ClipboardList size={22} className="text-white" /></div>}
            footer={(
                <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-gray-100 bg-gray-50 shrink-0">
                    <button
                        type="button"
                        onClick={onClose}
                        className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50"
                    >
                        {t('common.cancel')}
                    </button>
                    <button
                        type="button"
                        onClick={handleCreate}
                        disabled={creating}
                        className="inline-flex items-center gap-2 px-6 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors font-medium shadow-sm disabled:opacity-60"
                    >
                        {creating ? (t('common.saving') || 'Saving...') : t('qa.case.create')}
                    </button>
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
                        <label className="block text-sm font-medium text-gray-700 mb-1">
                            {t('qa.field.title')} <span className="text-red-500">*</span>
                        </label>
                        <div className="relative">
                            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500 font-medium pointer-events-none">
                                {t('qa.case.prefix')}
                            </span>
                            <input
                                type="text"
                                value={createForm.title || ''}
                                onChange={(e) => setCreateForm((prev) => ({ ...prev, title: stripCasePrefix(e.target.value) }))}
                                required
                                className="w-full pl-[66px] pr-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                            />
                        </div>
                    </div>

                    {/* Basic Info Card */}
                    <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
                        <h3 className={cardTitleClass}>
                            <span className={cardTitleIconClass}>
                                <ListChecks size={14} />
                            </span>
                            <span>{tt('qa.case.drawer.section.caseMeta', 'Case Meta')}</span>
                        </h3>
                        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1">{t('qa.detail.createdBy')}</label>
                                <MemberSingleSelect
                                    members={members}
                                    selectedId={createForm.createdBy || null}
                                    onChange={(id) => setCreateForm((prev) => ({ ...prev, createdBy: id ? String(id) : null }))}
                                    placeholder={t('qa.detail.createdBy')}
                                />
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1">
                                    {t('qa.field.priority')} <span className="text-red-500">*</span>
                                </label>
                                <StandardCombox
                                    options={prioritySelectOptions}
                                    value={createForm.priority || 'Level 3'}
                                    onChange={(value) => setCreateForm((prev) => ({ ...prev, priority: (String(value || 'Level 3')) as NonNullable<QATestCase['priority']> }))}
                                    className="w-full"
                                />
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1">{t('qa.field.caseStatus')}</label>
                                <div className="w-full px-3 py-2 border border-gray-200 rounded-lg bg-gray-50 text-gray-600 text-sm">
                                    {t('qa.caseStatus.pendingReview')}
                                </div>
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1">
                                    {t('qa.field.testCaseType')} <span className="text-red-500">*</span>
                                </label>
                                <StandardCombox
                                    options={testCaseTypeSelectOptions}
                                    value={createForm.testCaseType || ''}
                                    onChange={(value) => setCreateForm((prev) => ({ ...prev, testCaseType: (String(value || '') || null) as QATestCase['testCaseType'] }))}
                                    className="w-full"
                                />
                            </div>
                        </div>
                    </div>

                    {/* Applicable Phase Card */}
                    <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
                        <label className="block text-sm font-medium text-gray-700 mb-1">{t('qa.field.applicablePhase')}</label>
                        <ApplicablePhaseMultiSelect
                            options={applicablePhaseOptions.map(({ value, labelKey }) => ({ value, label: t(labelKey) }))}
                            selectedValues={Array.isArray(createForm.applicablePhase) ? createForm.applicablePhase : []}
                            onChange={(values) => setCreateForm((prev) => ({ ...prev, applicablePhase: values as QATestCase['applicablePhase'] }))}
                            placeholder={t('qa.field.applicablePhase')}
                        />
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
                                    setCreateForm((prev) => ({ ...prev, qaResourceMenuRef: null, qaModuleId: null }));
                                }}
                                selectionMode="single"
                                showLabel={false}
                                placeholder={t('qa.defects.selectProductLine')}
                            />
                        </div>
                        <div className="mt-4">
                            <label className="block text-sm font-medium text-gray-700 mb-1">{t('qa.field.qaModule')}</label>
                            <ResourceMenuCascadeSelect
                                productLineId={productLineIds[0] || null}
                                value={createForm.qaResourceMenuRef ?? null}
                                onChange={(ref) =>
                                    setCreateForm((prev) => ({
                                        ...prev,
                                        qaResourceMenuRef: ref,
                                        qaModuleId: ref ? null : prev.qaModuleId,
                                    }))
                                }
                                disabled={productLineIds.length === 0}
                                t={t}
                            />
                        </div>
                    </div>

                    {/* Preconditions Card */}
                    <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
                        <label className="block text-sm font-medium text-gray-700 mb-1">{t('qa.field.preconditions')}</label>
                        <textarea
                            value={createForm.preconditions || ''}
                            onChange={(e) => setCreateForm((prev) => ({ ...prev, preconditions: e.target.value }))}
                            rows={3}
                            className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                        />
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
                                onClick={addCreateStep}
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
                                    {(createForm.testSteps || []).length === 0 ? (
                                        <tr>
                                            <td colSpan={4} className="px-3 py-4 text-sm text-gray-500">{t('qa.case.empty')}</td>
                                        </tr>
                                    ) : (createForm.testSteps || []).map((step, index) => (
                                        <tr key={`${index}-${step.stepNumber}`}>
                                            <td className="px-2 sm:px-3 py-2 text-sm text-gray-600 align-top">{step.stepNumber}</td>
                                            <td className="px-3 py-2">
                                                <textarea
                                                    value={step.stepDescription}
                                                    onChange={(e) => updateCreateStep(index, 'stepDescription', e.target.value)}
                                                    rows={2}
                                                    placeholder={t('qa.field.operation')}
                                                    className="w-full max-w-full resize-y px-2 py-1 border border-gray-300 rounded text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                                                />
                                            </td>
                                            <td className="px-3 py-2">
                                                <textarea
                                                    value={step.expectedResult}
                                                    onChange={(e) => updateCreateStep(index, 'expectedResult', e.target.value)}
                                                    rows={2}
                                                    placeholder={t('qa.field.expectedResult')}
                                                    className="w-full max-w-full resize-y px-2 py-1 border border-gray-300 rounded text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                                                />
                                            </td>
                                            <td className="px-2 sm:px-3 py-2 align-top">
                                                <button
                                                    type="button"
                                                    onClick={() => removeCreateStep(index)}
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
                                value={createForm.caseNotes || ''}
                                onChange={(e) => setCreateForm((prev) => ({ ...prev, caseNotes: e.target.value }))}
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

export default QACreateTestCaseDrawer;
