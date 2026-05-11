import React, { useEffect, useState } from 'react';
import { ClipboardList } from 'lucide-react';
import { QATestCase } from '../../../types';
import { api } from '../../../services/api';
import MemberAvatarName from '../shared/MemberAvatarName';
import StandardDrawer from '../../uicontrols/StandardDrawer';
import StandardCombox from '../../uicontrols/StandardCombox';

interface ReadonlyCaseDrawerProps {
    isOpen: boolean;
    t: (key: string) => string;
    readonlyTestCase: QATestCase | null;
    readonlyCaseStatus: 'pass' | 'failed' | 'ignore' | 'block';
    setReadonlyCaseStatus: React.Dispatch<React.SetStateAction<'pass' | 'failed' | 'ignore' | 'block'>>;
    savingReadonlyCaseStatus: boolean;
    onClose: () => void;
    onSave: () => void;
}

const ReadonlyCaseDrawer: React.FC<ReadonlyCaseDrawerProps> = ({
    isOpen,
    t,
    readonlyTestCase,
    readonlyCaseStatus,
    setReadonlyCaseStatus,
    savingReadonlyCaseStatus,
    onClose,
    onSave
}) => {
    const [activeTab, setActiveTab] = useState<'details' | 'testSteps'>('details');
    const [memberAvatarUrl, setMemberAvatarUrl] = useState<string>('');

    useEffect(() => {
        if (!isOpen || !readonlyTestCase) return;
        const ids = [readonlyTestCase.assignedTo, readonlyTestCase.createdBy]
            .filter((memberId): memberId is string => Boolean(memberId))
            .map((memberId) => String(memberId));
        if (!ids.length) {
            setMemberAvatarUrl('');
            return;
        }
        let cancelled = false;
        api.getCustomerDirectoryMembers(ids)
            .then((rows) => {
                if (cancelled) return;
                const byId = new Map((Array.isArray(rows) ? rows : []).map((member) => [String(member.id), String(member.avatarUrl || '')]));
                const nextUrl = byId.get(String(readonlyTestCase.assignedTo || ''))
                    || byId.get(String(readonlyTestCase.createdBy || ''))
                    || '';
                setMemberAvatarUrl(nextUrl);
            })
            .catch(() => {
                if (!cancelled) setMemberAvatarUrl('');
            });
        return () => { cancelled = true; };
    }, [isOpen, readonlyTestCase]);

    if (!isOpen || !readonlyTestCase) return null;
    const statusOptions = [
        { value: 'pass', label: t('qa.status.passed') || 'Passed' },
        { value: 'failed', label: t('qa.status.failed') || 'Failed' },
        { value: 'ignore', label: t('qa.status.archived') || 'Ignore' },
        { value: 'block', label: t('qa.status.blocked') || 'Blocked' },
    ];
    return (
        <StandardDrawer
            isOpen={isOpen}
            onClose={onClose}
            title={t('qa.case.detail')}
            subtitle={`ID: ${readonlyTestCase.id}`}
            widthClass="w-full md:w-[900px]"
            headerIcon={<ClipboardList size={22} />}
            footer={(
                <>
                    <button
                        type="button"
                        onClick={onClose}
                        className="px-6 py-2 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-100 transition-colors font-medium"
                    >
                        {t('common.cancel')}
                    </button>
                    <button
                        type="button"
                        onClick={onSave}
                        disabled={savingReadonlyCaseStatus}
                        className="px-6 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors font-medium shadow-sm disabled:opacity-60"
                    >
                        {savingReadonlyCaseStatus ? (t('common.saving') || 'Saving...') : t('common.save')}
                    </button>
                </>
            )}
        >
                <div className="px-6 border-b border-gray-200 bg-white">
                    <div className="flex gap-6">
                        <button
                            type="button"
                            onClick={() => setActiveTab('details')}
                            className={`py-3 px-1 border-b-2 font-medium text-sm transition-colors ${activeTab === 'details'
                                ? 'border-indigo-600 text-indigo-600'
                                : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
                                }`}
                        >
                            {t('qa.tab.details')}
                        </button>
                        <button
                            type="button"
                            onClick={() => setActiveTab('testSteps')}
                            className={`py-3 px-1 border-b-2 font-medium text-sm transition-colors ${activeTab === 'testSteps'
                                ? 'border-indigo-600 text-indigo-600'
                                : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
                                }`}
                        >
                            {t('qa.field.testSteps')}
                        </button>
                    </div>
                </div>
                <div className="p-6 flex-1 min-h-0 overflow-y-auto space-y-4 bg-gray-50/50">
                    {activeTab === 'details' ? (
                        <>
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">{t('qa.field.title')}</label>
                        <div className="relative">
                            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500 font-medium pointer-events-none">
                                CASE -
                            </span>
                            <div className="w-full pl-[66px] pr-3 py-2 border border-gray-300 rounded-lg bg-white text-sm text-gray-900">
                                {String(readonlyTestCase.title || '').replace(/^CASE\s*-\s*/i, '').trim() || '-'}
                            </div>
                        </div>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                        <div>
                            <label className="block text-sm font-medium text-gray-700 mb-1">{t('qa.field.testCaseType')}</label>
                            <div className="px-3 py-2 rounded-lg border border-gray-300 bg-white text-sm text-gray-800">{readonlyTestCase.testCaseType || '-'}</div>
                        </div>
                        <div>
                            <label className="block text-sm font-medium text-gray-700 mb-1">{t('qa.field.applicablePhase')}</label>
                            <div className="px-3 py-2 rounded-lg border border-gray-300 bg-white text-sm text-gray-800">
                                {Array.isArray(readonlyTestCase.applicablePhase)
                                    ? (readonlyTestCase.applicablePhase.length > 0 ? readonlyTestCase.applicablePhase.join(', ') : '-')
                                    : (readonlyTestCase.applicablePhase || '-')}
                            </div>
                        </div>
                        <div>
                            <label className="block text-sm font-medium text-gray-700 mb-1">{t('qa.field.status')}</label>
                            <StandardCombox
                                options={statusOptions}
                                value={readonlyCaseStatus}
                                onChange={(value) => setReadonlyCaseStatus(String(value) as 'pass' | 'failed' | 'ignore' | 'block')}
                                className="w-full"
                            />
                        </div>
                    </div>
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">{t('qa.field.expections')}</label>
                        <div
                            className="px-3 py-2 rounded-lg border border-gray-300 bg-white text-sm text-gray-800 prose prose-sm max-w-none break-words"
                            dangerouslySetInnerHTML={{ __html: String(readonlyTestCase.expections || '').trim() || '<p>-</p>' }}
                        />
                    </div>
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">{t('qa.field.preconditions')}</label>
                        <div className="px-3 py-2 rounded-lg border border-gray-300 bg-white text-sm text-gray-800 whitespace-pre-wrap break-words">
                            {readonlyTestCase.preconditions || '-'}
                        </div>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                        <div>
                            <label className="block text-sm font-medium text-gray-700 mb-1">{t('qa.field.owner')}</label>
                            <div className="px-3 py-2 rounded-lg border border-gray-300 bg-white text-sm text-gray-800">
                                <MemberAvatarName
                                    name={readonlyTestCase.assignedToName || readonlyTestCase.createdByName}
                                    avatarUrl={memberAvatarUrl}
                                    size="sm"
                                    textClassName="text-gray-800 text-sm"
                                />
                            </div>
                        </div>
                        <div>
                            <label className="block text-sm font-medium text-gray-700 mb-1">{t('qa.field.priority')}</label>
                            <div className="px-3 py-2 rounded-lg border border-gray-300 bg-white text-sm text-gray-800">
                                {readonlyTestCase.priority || 'Level 3'}
                            </div>
                        </div>
                        <div>
                            <label className="block text-sm font-medium text-gray-700 mb-1">{t('qa.field.tags')}</label>
                            <div className="px-3 py-2 rounded-lg border border-gray-300 bg-white text-sm text-gray-800">
                                {Array.isArray(readonlyTestCase.tags) && readonlyTestCase.tags.length > 0
                                    ? readonlyTestCase.tags.join(', ')
                                    : '-'}
                            </div>
                        </div>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                        <div>
                            <label className="block text-sm font-medium text-gray-700 mb-1">{t('qa.field.productLine')}</label>
                            <div className="px-3 py-2 rounded-lg border border-gray-300 bg-white text-sm text-gray-800">
                                {readonlyTestCase.productLineName || '-'}
                            </div>
                        </div>
                        <div>
                            <label className="block text-sm font-medium text-gray-700 mb-1">{t('qa.field.productPage')}</label>
                            <div className="px-3 py-2 rounded-lg border border-gray-300 bg-white text-sm text-gray-800">
                                {readonlyTestCase.productPage || '-'}
                            </div>
                        </div>
                        <div>
                            <label className="block text-sm font-medium text-gray-700 mb-1">{t('qa.field.featureName')}</label>
                            <div className="px-3 py-2 rounded-lg border border-gray-300 bg-white text-sm text-gray-800">
                                {readonlyTestCase.featureName || '-'}
                            </div>
                        </div>
                    </div>
                        </>
                    ) : (
                        <div>
                            <div className="flex items-center justify-between mb-2">
                                <label className="block text-sm font-medium text-gray-700">{t('qa.field.testSteps')}</label>
                            </div>
                            <div className="overflow-x-auto border border-gray-200 rounded-lg bg-white">
                                <table className="w-full text-left border-collapse min-w-[900px]">
                                    <thead>
                                        <tr className="bg-gray-50 text-gray-600 text-xs uppercase tracking-wider border-b border-gray-200">
                                            <th className="px-3 py-2 font-medium w-20">{t('qa.field.stepNo')}</th>
                                            <th className="px-3 py-2 font-medium">{t('qa.field.operation')}</th>
                                            <th className="px-3 py-2 font-medium">{t('qa.field.expectedResult')}</th>
                                            <th className="px-3 py-2 font-medium">{t('qa.field.notes')}</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-gray-100">
                                        {Array.isArray(readonlyTestCase.testSteps) && readonlyTestCase.testSteps.length > 0 ? (
                                            readonlyTestCase.testSteps.map((step, index) => (
                                                <tr key={`${readonlyTestCase.id}-step-${index}`}>
                                                    <td className="px-3 py-2 text-sm text-gray-600 align-top">{step?.stepNumber || index + 1}</td>
                                                    <td className="px-3 py-2 text-sm text-gray-800 whitespace-pre-wrap break-words align-top">{step?.stepDescription || '-'}</td>
                                                    <td className="px-3 py-2 text-sm text-gray-800 whitespace-pre-wrap break-words align-top">{step?.expectedResult || '-'}</td>
                                                    <td className="px-3 py-2 text-sm text-gray-800 whitespace-pre-wrap break-words align-top">{step?.notes || '-'}</td>
                                                </tr>
                                            ))
                                        ) : (
                                            <tr>
                                                <td colSpan={4} className="px-3 py-4 text-sm text-gray-500">{t('qa.case.empty')}</td>
                                            </tr>
                                        )}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    )}
                </div>
        </StandardDrawer>
    );
};

export default ReadonlyCaseDrawer;
