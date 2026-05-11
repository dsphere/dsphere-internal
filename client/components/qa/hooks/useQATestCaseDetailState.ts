import { useCallback, useMemo } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import { api } from '../../../services/api';
import { ProductLine, ProductRequirement, QATestCase, RDTask, SalesMember, Ticket } from '../../../types';

type ErrorDialogState = { isOpen: boolean; title: string; message: string };

type UseQATestCaseDetailStateParams = {
    form: Partial<QATestCase>;
    setForm: Dispatch<SetStateAction<Partial<QATestCase>>>;
    isReadonly: boolean;
    isNew: boolean;
    testCaseId?: string;
    deleting: boolean;
    setDeleting: Dispatch<SetStateAction<boolean>>;
    setShowDeleteConfirm: Dispatch<SetStateAction<boolean>>;
    setIsDetailDrawerOpen: Dispatch<SetStateAction<boolean>>;
    setIsLinkRequirementDrawerOpen: Dispatch<SetStateAction<boolean>>;
    setIsLinkRdTaskDrawerOpen: Dispatch<SetStateAction<boolean>>;
    setIsLinkTicketDrawerOpen: Dispatch<SetStateAction<boolean>>;
    productLines: ProductLine[];
    members: SalesMember[];
    requirements: ProductRequirement[];
    rdTasks: RDTask[];
    tickets: Ticket[];
    returnQATab: string;
    navigate: (to: string) => void;
    t: (key: string) => string;
    setErrorDialog: Dispatch<SetStateAction<ErrorDialogState>>;
};

const testCaseTypeKeyMap: Record<string, string> = {
    'Unit Testing': 'unit',
    'Interface Testing': 'interface',
    'Functional Testing': 'functional',
    'Performance Testing': 'performance',
    'Security Testing': 'security',
    'Compatibility Testing': 'compatibility',
    'Reliability Testing': 'reliability'
};

const applicablePhaseKeyMap: Record<string, string> = {
    'Unit Testing Phase': 'unit',
    'Functional Testing Phase': 'functional',
    'Integration Testing Phase': 'integration',
    'System Testing Phase': 'system',
    'Smoke Testing Phase': 'smoke',
    'Version Verification Phase': 'versionVerification'
};

export const useQATestCaseDetailState = ({
    form,
    setForm,
    isReadonly,
    isNew,
    testCaseId,
    deleting,
    setDeleting,
    setShowDeleteConfirm,
    setIsDetailDrawerOpen,
    setIsLinkRequirementDrawerOpen,
    setIsLinkRdTaskDrawerOpen,
    setIsLinkTicketDrawerOpen,
    productLines,
    members,
    requirements,
    rdTasks,
    tickets,
    returnQATab,
    navigate,
    t,
    setErrorDialog
}: UseQATestCaseDetailStateParams) => {
    const persistLinkedRequirements = useCallback(async (nextRequirementIds: string[]) => {
        setForm((prev) => ({ ...prev, linkedProductRequirementIds: nextRequirementIds }));
        if (isNew || !testCaseId) return;
        try {
            const updated = await api.updateQATestCase(testCaseId, { linkedProductRequirementIds: nextRequirementIds });
            setForm((prev) => ({
                ...prev,
                ...updated,
                testSteps: Array.isArray(updated.testSteps) ? updated.testSteps : (prev.testSteps || []),
                tags: Array.isArray(updated.tags) ? updated.tags : (prev.tags || []),
                linkedProductRequirementIds: updated.linkedProductRequirementIds || nextRequirementIds,
                linkedRdTaskIds: updated.linkedRdTaskIds || (prev.linkedRdTaskIds || []),
                linkedTicketIds: updated.linkedTicketIds || (prev.linkedTicketIds || [])
            }));
        } catch (error) {
            console.error('Failed to persist linked requirements:', error);
        }
    }, [isNew, setForm, testCaseId]);

    const persistLinkedRdTasks = useCallback(async (nextRdTaskIds: string[]) => {
        setForm((prev) => ({ ...prev, linkedRdTaskIds: nextRdTaskIds }));
        if (isNew || !testCaseId) return;
        try {
            const updated = await api.updateQATestCase(testCaseId, { linkedRdTaskIds: nextRdTaskIds });
            setForm((prev) => ({
                ...prev,
                ...updated,
                testSteps: Array.isArray(updated.testSteps) ? updated.testSteps : (prev.testSteps || []),
                tags: Array.isArray(updated.tags) ? updated.tags : (prev.tags || []),
                linkedProductRequirementIds: updated.linkedProductRequirementIds || (prev.linkedProductRequirementIds || []),
                linkedRdTaskIds: updated.linkedRdTaskIds || nextRdTaskIds,
                linkedTicketIds: updated.linkedTicketIds || (prev.linkedTicketIds || [])
            }));
        } catch (error) {
            console.error('Failed to persist linked R&D tasks:', error);
        }
    }, [isNew, setForm, testCaseId]);

    const persistLinkedTickets = useCallback(async (nextTicketIds: string[]) => {
        setForm((prev) => ({ ...prev, linkedTicketIds: nextTicketIds }));
        if (isNew || !testCaseId) return;
        try {
            const updated = await api.updateQATestCase(testCaseId, { linkedTicketIds: nextTicketIds });
            setForm((prev) => ({
                ...prev,
                ...updated,
                testSteps: Array.isArray(updated.testSteps) ? updated.testSteps : (prev.testSteps || []),
                tags: Array.isArray(updated.tags) ? updated.tags : (prev.tags || []),
                linkedProductRequirementIds: updated.linkedProductRequirementIds || (prev.linkedProductRequirementIds || []),
                linkedRdTaskIds: updated.linkedRdTaskIds || (prev.linkedRdTaskIds || []),
                linkedTicketIds: updated.linkedTicketIds || nextTicketIds
            }));
        } catch (error) {
            console.error('Failed to persist linked tickets:', error);
        }
    }, [isNew, setForm, testCaseId]);

    const openLinkRequirementDrawer = useCallback(() => {
        setIsLinkRequirementDrawerOpen(true);
    }, [setIsLinkRequirementDrawerOpen]);

    const openLinkRdTaskDrawer = useCallback(() => {
        setIsLinkRdTaskDrawerOpen(true);
    }, [setIsLinkRdTaskDrawerOpen]);

    const openLinkTicketDrawer = useCallback(() => {
        setIsLinkTicketDrawerOpen(true);
    }, [setIsLinkTicketDrawerOpen]);

    const handleDelete = useCallback(() => {
        if (isReadonly || isNew || !testCaseId || deleting) return;
        setShowDeleteConfirm(true);
    }, [deleting, isNew, isReadonly, setShowDeleteConfirm, testCaseId]);

    const handleConfirmDelete = useCallback(async () => {
        if (isNew || !testCaseId) return;
        try {
            setDeleting(true);
            await api.deleteQATestCase(testCaseId);
            setShowDeleteConfirm(false);
            setIsDetailDrawerOpen(false);
            navigate(`/qa?tab=${encodeURIComponent(returnQATab)}`);
        } catch (error: any) {
            console.error('Failed to delete QA test case:', error);
            setErrorDialog({
                isOpen: true,
                title: t('qa.case.deleteTitle') || 'Delete test case',
                message: error?.response?.data?.error || t('qa.error.deleteFailed') || 'Failed to delete test case.'
            });
        } finally {
            setDeleting(false);
        }
    }, [
        isNew,
        navigate,
        returnQATab,
        setDeleting,
        setErrorDialog,
        setIsDetailDrawerOpen,
        setShowDeleteConfirm,
        t,
        testCaseId
    ]);

    const selectedRequirementCount = useMemo(
        () => (form.linkedProductRequirementIds || []).length,
        [form.linkedProductRequirementIds]
    );
    const selectedRdTaskCount = useMemo(
        () => (form.linkedRdTaskIds || []).length,
        [form.linkedRdTaskIds]
    );
    const linkedRequirements = useMemo(() => {
        const byId = new Map(requirements.map((req) => [req.id, req]));
        return (form.linkedProductRequirementIds || []).map((reqId) => byId.get(reqId)).filter(Boolean) as ProductRequirement[];
    }, [requirements, form.linkedProductRequirementIds]);

    const linkedRdTasks = useMemo(() => {
        const byId = new Map(rdTasks.map((task) => [task.id, task]));
        return (form.linkedRdTaskIds || []).map((taskId) => byId.get(taskId)).filter(Boolean) as RDTask[];
    }, [rdTasks, form.linkedRdTaskIds]);

    const linkedTickets = useMemo(() => {
        const byId = new Map(tickets.map((ticket) => [ticket.id, ticket]));
        return (form.linkedTicketIds || []).map((ticketId) => byId.get(ticketId)).filter(Boolean) as Ticket[];
    }, [tickets, form.linkedTicketIds]);

    const productLineName = useMemo(
        () => productLines.find((pl) => pl.id === form.productLineId)?.name || form.productLineName || '-',
        [form.productLineId, form.productLineName, productLines]
    );
    const priorityLabel = form.priority || 'Level 3';
    const caseStatusLabel = t(
        `qa.caseStatus.${form.caseStatus === 'Normal' ? 'normal' : form.caseStatus === 'Blocked' ? 'blocked' : form.caseStatus === 'Researching' ? 'researching' : 'pendingReview'}`
    );
    const testCaseTypeLabel = form.testCaseType
        ? t(`qa.option.testCaseType.${testCaseTypeKeyMap[form.testCaseType] || 'others'}`)
        : '-';
    const applicablePhaseLabel = Array.isArray(form.applicablePhase) && form.applicablePhase.length > 0
        ? form.applicablePhase.map((phase) => t(`qa.option.applicablePhase.${applicablePhaseKeyMap[phase] || 'versionVerification'}`)).join(', ')
        : '-';
    const createdByMember = useMemo(
        () =>
            members.find((member) => String(member.id) === String(form.createdBy || ''))
            || members.find((member) => member.name === form.createdByName),
        [form.createdBy, form.createdByName, members]
    );

    return {
        selectedRequirementCount,
        selectedRdTaskCount,
        linkedRequirements,
        linkedRdTasks,
        linkedTickets,
        productLineName,
        priorityLabel,
        caseStatusLabel,
        testCaseTypeLabel,
        applicablePhaseLabel,
        createdByMember,
        openLinkRequirementDrawer,
        openLinkRdTaskDrawer,
        openLinkTicketDrawer,
        persistLinkedRequirements,
        persistLinkedRdTasks,
        persistLinkedTickets,
        handleDelete,
        handleConfirmDelete
    };
};
