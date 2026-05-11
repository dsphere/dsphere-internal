import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../../services/api';
import { BrowserWorkflowRecordingDetail, ProductRequirement, QATestCase, RDTask, Ticket } from '../../types';
import StandardDrawer from './StandardDrawer';
import TestCaseTabStrip from '../qa/shared/TestCaseTabStrip';
import TestCaseDetailsTab from '../qa/tabs/test-case-detail/TestCaseDetailsTab';
import TestCaseTestStepsTab from '../qa/tabs/test-case-detail/TestCaseTestStepsTab';
import TestCaseWorkflowTab from '../qa/tabs/test-case-detail/TestCaseWorkflowTab';
import TestCaseLinkedRequirementsTab from '../qa/tabs/test-case-detail/TestCaseLinkedRequirementsTab';
import TestCaseLinkedRdTasksTab from '../qa/tabs/test-case-detail/TestCaseLinkedRdTasksTab';
import TestCaseLinkedTicketsTab from '../qa/tabs/test-case-detail/TestCaseLinkedTicketsTab';

interface TestCasePreviewDrawerProps {
    isOpen: boolean;
    t: (key: string) => string;
    testCase: QATestCase | null;
    onClose: () => void;
}

const TestCasePreviewDrawer: React.FC<TestCasePreviewDrawerProps> = ({
    isOpen,
    t,
    testCase,
    onClose
}) => {
    const navigate = useNavigate();
    const [activeTab, setActiveTab] = useState<'details' | 'testSteps' | 'workflow' | 'linkedRequirements' | 'linkedRdTasks' | 'linkedTickets'>('details');
    const [requirements, setRequirements] = useState<ProductRequirement[]>([]);
    const [rdTasks, setRdTasks] = useState<RDTask[]>([]);
    const [tickets, setTickets] = useState<Ticket[]>([]);

    useEffect(() => {
        if (!testCase) return;
        if (!isOpen) return;
        setActiveTab('details');
    }, [isOpen, testCase?.id]);

    useEffect(() => {
        let cancelled = false;
        if (!testCase) return () => { cancelled = true; };
        if (!isOpen) return () => { cancelled = true; };
        const requirementIds = (testCase.linkedProductRequirementIds || []).map((id) => String(id)).filter(Boolean);
        if (requirementIds.length === 0) {
            setRequirements([]);
            return () => { cancelled = true; };
        }
        (async () => {
            const rows = await Promise.all(
                requirementIds.map((id) => api.getProductRequirement(id).catch(() => null))
            );
            if (cancelled) return;
            setRequirements(rows.filter(Boolean) as ProductRequirement[]);
        })();
        return () => { cancelled = true; };
    }, [isOpen, testCase?.id, JSON.stringify(testCase?.linkedProductRequirementIds || [])]);

    useEffect(() => {
        let cancelled = false;
        if (!testCase) return () => { cancelled = true; };
        if (!isOpen) return () => { cancelled = true; };
        const rdTaskIds = (testCase.linkedRdTaskIds || []).map((id) => String(id)).filter(Boolean);
        if (rdTaskIds.length === 0) {
            setRdTasks([]);
            return () => { cancelled = true; };
        }
        (async () => {
            const rows = await Promise.all(
                rdTaskIds.map((id) => api.getRDTaskById(id).catch(() => null))
            );
            if (cancelled) return;
            setRdTasks(rows.filter(Boolean) as RDTask[]);
        })();
        return () => { cancelled = true; };
    }, [isOpen, testCase?.id, JSON.stringify(testCase?.linkedRdTaskIds || [])]);

    useEffect(() => {
        let cancelled = false;
        if (!testCase) return () => { cancelled = true; };
        if (!isOpen) return () => { cancelled = true; };
        const ticketIds = (testCase.linkedTicketIds || []).map((id) => String(id)).filter(Boolean);
        if (ticketIds.length === 0) {
            setTickets([]);
            return () => { cancelled = true; };
        }
        (async () => {
            const rows = await Promise.all(
                ticketIds.map((id) => api.getTicketById(id).catch(() => null))
            );
            if (cancelled) return;
            setTickets(rows.filter(Boolean) as Ticket[]);
        })();
        return () => { cancelled = true; };
    }, [isOpen, testCase?.id, JSON.stringify(testCase?.linkedTicketIds || [])]);

    if (!testCase) return null;

    const productLineName = String(testCase.productLineName || '').trim() || '-';
    const testCaseTypeLabel = String(testCase.testCaseType || '').trim() || '-';
    const applicablePhaseLabel = (testCase.applicablePhase || []).length > 0 ? (testCase.applicablePhase || []).join(', ') : '-';
    const priorityLabel = String(testCase.priority || '').trim() || '-';
    const caseStatusLabel = String(testCase.caseStatus || '').trim() || '-';

    const getStatusBadgeClass = (status?: string | null) => {
        const normalized = String(status || '').toLowerCase();
        if (normalized.includes('done') || normalized.includes('pass') || normalized.includes('closed')) return 'bg-emerald-50 text-emerald-700 border-emerald-200';
        if (normalized.includes('fail') || normalized.includes('reject') || normalized.includes('error')) return 'bg-red-50 text-red-700 border-red-200';
        if (normalized.includes('block') || normalized.includes('pending')) return 'bg-amber-50 text-amber-700 border-amber-200';
        if (normalized.includes('progress') || normalized.includes('testing')) return 'bg-blue-50 text-blue-700 border-blue-200';
        return 'bg-gray-100 text-gray-700 border-gray-200';
    };
    const priorityBadgeClass = (() => {
        if (testCase.priority === 'Level 1') return 'bg-red-100 text-red-800 border-red-200';
        if (testCase.priority === 'Level 2') return 'bg-orange-100 text-orange-800 border-orange-200';
        if (testCase.priority === 'Level 4') return 'bg-gray-100 text-gray-700 border-gray-200';
        if (testCase.priority === 'Level 5') return 'bg-gray-50 text-gray-600 border-gray-200';
        return 'bg-yellow-100 text-yellow-800 border-yellow-200';
    })();
    const caseStatusBadgeClass = (() => {
        if (testCase.caseStatus === 'Normal') return 'bg-emerald-100 text-emerald-800 border-emerald-200';
        if (testCase.caseStatus === 'Blocked') return 'bg-red-100 text-red-800 border-red-200';
        if (testCase.caseStatus === 'Researching') return 'bg-blue-100 text-blue-800 border-blue-200';
        return 'bg-amber-100 text-amber-800 border-amber-200';
    })();

    const stripHtml = (value?: string) => {
        if (!value) return '';
        return value
            .replace(/<[^>]*>/g, ' ')
            .replace(/&nbsp;/gi, ' ')
            .replace(/\s+/g, ' ')
            .trim();
    };

    const resolveActiveWorkflowRecordingId = (step?: Partial<NonNullable<QATestCase['testSteps']>[number]> | null) => {
        const active = String(step?.activeWorkflowRecordingId || '').trim();
        if (active) return active;
        const first = String((step?.workflowRecordings || [])[0]?.recordingId || '').trim();
        return first;
    };
    const resolveStepLinkedRecordingIds = (step: Partial<NonNullable<QATestCase['testSteps']>[number]> | null | undefined) => {
        const ids = (step?.workflowRecordings || []).map((recording) => String(recording?.recordingId || '').trim()).filter(Boolean);
        return Array.from(new Set(ids));
    };

    return (
        <StandardDrawer
            isOpen={isOpen}
            onClose={onClose}
            title={testCase.title || t('qa.case.detail') || 'Test Case Detail'}
            subtitle={`${testCase.caseNo ? `#${testCase.caseNo}` : ''} ${testCase.qaModulePath || testCase.qaModuleName || ''}`.trim()}
            widthClass="w-full md:w-[80vw] md:min-w-[900px]"
        >
            <div className="space-y-5">
                <TestCaseTabStrip
                    activeTab={activeTab}
                    onTabChange={setActiveTab}
                    testStepsCount={(testCase.testSteps || []).length}
                    workflowCount={(testCase.testSteps || []).length}
                    linkedRequirementsCount={(testCase.linkedProductRequirementIds || []).length}
                    linkedRdTasksCount={(testCase.linkedRdTaskIds || []).length}
                    linkedTicketsCount={(testCase.linkedTicketIds || []).length}
                    t={t}
                />

                {activeTab === 'details' ? (
                    <TestCaseDetailsTab
                        form={testCase}
                        productLineName={productLineName}
                        testCaseTypeLabel={testCaseTypeLabel}
                        applicablePhaseLabel={applicablePhaseLabel}
                        createdByName={testCase.createdByName || undefined}
                        createdByAvatarUrl={undefined}
                        priorityLabel={priorityLabel}
                        caseStatusLabel={caseStatusLabel}
                        priorityBadgeClass={priorityBadgeClass}
                        caseStatusBadgeClass={caseStatusBadgeClass}
                        stripHtml={stripHtml}
                        t={t}
                    />
                ) : null}
                {activeTab === 'testSteps' ? (
                    <TestCaseTestStepsTab
                        steps={testCase.testSteps || []}
                        isReadonly
                        stripHtml={stripHtml}
                        resolveActiveWorkflowRecordingId={resolveActiveWorkflowRecordingId}
                        stepRelayByIndex={{}}
                        formatRelayStatusLabel={(status) => status}
                        onEditStep={() => undefined}
                        onRecordStep={() => undefined}
                        onReplayStep={() => undefined}
                        t={t}
                    />
                ) : null}
                {activeTab === 'workflow' ? (
                    <TestCaseWorkflowTab
                        steps={testCase.testSteps || []}
                        stepRelayByIndex={{}}
                        recordingDetailsById={{} as Record<string, BrowserWorkflowRecordingDetail>}
                        loadingRecordingIds={[]}
                        resolveStepRecordingId={resolveActiveWorkflowRecordingId}
                        resolveStepLinkedRecordingIds={resolveStepLinkedRecordingIds}
                        formatRelayStatusLabel={(status) => status}
                        t={t}
                    />
                ) : null}
                {activeTab === 'linkedRequirements' ? (
                    <TestCaseLinkedRequirementsTab
                        requirements={requirements}
                        isReadonly
                        getStatusBadgeClass={getStatusBadgeClass}
                        onOpenRequirement={(id) => navigate(`/product/requirements/${encodeURIComponent(id)}?tab=PRODUCT_REQUIREMENTS&reqTab=REQUIREMENTS`)}
                        onRemoveRequirement={() => undefined}
                        t={t}
                    />
                ) : null}
                {activeTab === 'linkedRdTasks' ? (
                    <TestCaseLinkedRdTasksTab
                        rdTasks={rdTasks}
                        isReadonly
                        getStatusBadgeClass={getStatusBadgeClass}
                        onOpenRdTask={(id) => navigate(`/rd-tasks/${encodeURIComponent(id)}`)}
                        onRemoveRdTask={() => undefined}
                        t={t}
                    />
                ) : null}
                {activeTab === 'linkedTickets' ? (
                    <TestCaseLinkedTicketsTab
                        tickets={tickets}
                        isReadonly
                        getStatusBadgeClass={getStatusBadgeClass}
                        onOpenTicket={(id) => navigate(`/tickets/${encodeURIComponent(id)}`)}
                        onRemoveTicket={() => undefined}
                        t={t}
                    />
                ) : null}
            </div>
        </StandardDrawer>
    );
};

export default TestCasePreviewDrawer;
