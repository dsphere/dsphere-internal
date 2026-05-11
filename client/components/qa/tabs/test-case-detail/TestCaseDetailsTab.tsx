import React from 'react';
import { QATestCase } from '../../../../types';
import MemberAvatarName from '../../shared/MemberAvatarName';

type TestCaseDetailsTabProps = {
    form: Partial<QATestCase>;
    productLineName: string;
    testCaseTypeLabel: string;
    applicablePhaseLabel: string;
    createdByName?: string;
    createdByAvatarUrl?: string;
    priorityLabel: string;
    caseStatusLabel: string;
    priorityBadgeClass: string;
    caseStatusBadgeClass: string;
    stripHtml: (value?: string) => string;
    t: (key: string) => string;
};

const TestCaseDetailsTab: React.FC<TestCaseDetailsTabProps> = ({
    form,
    productLineName,
    testCaseTypeLabel,
    applicablePhaseLabel,
    createdByName,
    createdByAvatarUrl,
    priorityLabel,
    caseStatusLabel,
    priorityBadgeClass,
    caseStatusBadgeClass,
    stripHtml,
    t
}) => (
    <div className="space-y-5 animate-fade-in">
        <div className="bg-white border border-gray-200 rounded-xl p-5 space-y-5">
            <h4 className="text-sm font-semibold text-gray-700">{t('qa.detail.basicInfo')}</h4>
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 text-sm">
                <div>
                    <div className="text-xs font-medium text-gray-500">{t('qa.field.title')}</div>
                    <div className="mt-0.5 text-gray-800">{form.title || '-'}</div>
                </div>
                <div>
                    <div className="text-xs font-medium text-gray-500">{t('qa.case.caseNo')}</div>
                    <div className="mt-0.5 text-gray-800">{form.caseNo || '-'}</div>
                </div>
                <div>
                    <div className="text-xs font-medium text-gray-500">{t('qa.field.productLine')}</div>
                    <div className="mt-0.5 text-gray-800">{productLineName}</div>
                </div>
                <div>
                    <div className="text-xs font-medium text-gray-500">{t('qa.field.testCaseType')}</div>
                    <div className="mt-0.5 text-gray-800">{testCaseTypeLabel}</div>
                </div>
                <div>
                    <div className="text-xs font-medium text-gray-500">{t('qa.field.applicablePhase')}</div>
                    <div className="mt-0.5 text-gray-800">{applicablePhaseLabel}</div>
                </div>
                <div>
                    <div className="text-xs font-medium text-gray-500">{t('qa.field.qaModule')}</div>
                    <div className="mt-0.5 text-gray-800">{form.qaModulePath || form.qaModuleName || '-'}</div>
                    {form.qaModuleId && !form.qaResourceMenuRef ? (
                        <p className="text-amber-700 mt-1 text-xs">{t('qa.field.resourceModule.legacyModuleHint')}</p>
                    ) : null}
                </div>
                <div>
                    <div className="text-xs font-medium text-gray-500">{t('qa.detail.createdBy')}</div>
                    <div className="mt-0.5">
                        <MemberAvatarName
                            name={form.createdByName || createdByName}
                            avatarUrl={createdByAvatarUrl}
                            size="sm"
                            textClassName="text-gray-800 text-sm"
                        />
                    </div>
                </div>
                <div>
                    <div className="text-xs font-medium text-gray-500">{t('qa.detail.createdAt')}</div>
                    <div className="mt-0.5 text-gray-800">{form.createdAt ? new Date(form.createdAt).toLocaleDateString() : '-'}</div>
                </div>
                <div>
                    <div className="text-xs font-medium text-gray-500">{t('qa.detail.updatedAt')}</div>
                    <div className="mt-0.5 text-gray-800">{form.updatedAt ? new Date(form.updatedAt).toLocaleString() : '-'}</div>
                </div>
                <div>
                    <div className="text-xs font-medium text-gray-500">{t('qa.field.tags')}</div>
                    <div className="mt-0.5 text-gray-800">{(form.tags || []).length > 0 ? (form.tags || []).join(', ') : '-'}</div>
                </div>
            </div>
            <div>
                <div className="text-xs font-medium text-gray-500">{t('qa.field.preconditions')}</div>
                <div className="mt-0.5 text-sm text-gray-800 whitespace-pre-wrap break-words">{stripHtml(form.preconditions) || '-'}</div>
            </div>
            <div className="flex flex-wrap items-center gap-2 pt-1">
                <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${priorityBadgeClass}`}>
                    {t('qa.field.priority')}: {priorityLabel}
                </span>
                <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${caseStatusBadgeClass}`}>
                    {t('qa.field.caseStatus')}: {caseStatusLabel}
                </span>
            </div>
        </div>
    </div>
);

export default TestCaseDetailsTab;
