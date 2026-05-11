import React, { useState, useRef, useCallback } from 'react';
import type { NavigateFunction } from 'react-router-dom';
import { Edit2, FileText, Loader2, MessageSquare, Save, Trash2 } from 'lucide-react';
import type {
    Customer,
    ProductIteration,
    ProductLine,
    ProductLineFeature,
    QAModule,
    RDProject,
    RDTask,
    RDTaskFollowUp,
    SalesMember,
    Ticket,
    VibeCodeAgentConfig
} from '../../types';
import AttachmentManager from '../uicontrols/AttachmentManager';
import TodoFollowUpComposer, {
    type TodoFollowUpComposerMode,
    type TodoFollowUpComposerHandle
} from '../uicontrols/TodoFollowUpComposer';
import { type Member } from '../uicontrols/MemberSingleSelect';
import UserNameAvatar from '../uicontrols/UserNameAvatar';
import { formatDateTimeShort } from '../../utils/dateDisplay';
import { ALL_TASK_STATUSES, QUICK_STATUS_OPTIONS } from './RDTaskDrawer.constants';
import RDTaskReadonlyDetails from './RDTaskReadonlyDetails';
import RDTaskEditForm from './RDTaskEditForm';
import RDTaskTicketsPanel from './RDTaskTicketsPanel';
import RDTaskFollowUpList from './RDTaskFollowUpList';
import RDTaskActivityRenderer, { parseActivityContent } from './RDTaskActivityRenderer';
import RDTaskEnvironmentFields from './RDTaskEnvironmentFields';
import {
    DESIGN_DOC_TAB_LABEL_KEYS,
    type DesignDocType
} from './RDTaskDrawerDesignDocConstants';
import type { RDTaskDrawerTab } from './RDTaskDrawer.types';

const FOLLOWUP_INPUT_MODE_KEY = 'dsphere_rdtask_followup_input_mode';
function readInitialFollowUpInputMode(): TodoFollowUpComposerMode {
    try { return localStorage.getItem(FOLLOWUP_INPUT_MODE_KEY) === 'rich' ? 'rich' : 'simple'; } catch { return 'simple'; }
}

export interface RDTaskDrawerBodyProps {
    t: (key: string) => string;
    navigate: NavigateFunction;
    projectProp?: RDProject;
    project: RDProject;
    isDetailDrawer: boolean;
    activeTab: RDTaskDrawerTab;
    setActiveTab: (tab: RDTaskDrawerTab) => void;
    activeDetailSubTab: 'OVERVIEW' | DesignDocType;
    setActiveDetailSubTab: (tab: 'OVERVIEW' | DesignDocType) => void;
    currentDesignDocUrl: string;
    detailPanelTab: 'tickets' | 'followup' | 'attachments' | 'environments';
    isEditing: boolean;
    formData: Partial<RDTask>;
    initialTask: RDTask | null;
    members: SalesMember[];
    customers: Customer[];
    tickets: Ticket[];
    allTasks: RDTask[];
    childTasks: RDTask[];
    loadingChildTasks: boolean;
    productLineDropdownRef: React.RefObject<HTMLDivElement | null>;
    productLines: ProductLine[];
    loadingProductLines: boolean;
    isProductLineDropdownOpen: boolean;
    setIsProductLineDropdownOpen: React.Dispatch<React.SetStateAction<boolean>>;
    markProductLinePickedByUser: () => void;
    clearProductLineSelection: () => void;
    productFeatures: ProductLineFeature[];
    qaModules: QAModule[];
    loadingQaModules: boolean;
    selectedPrdDoc: { id: string; name: string; file_path?: string } | undefined;
    prdDocuments: Array<{ id: string; name: string; file_path?: string }>;
    activeLinkWarnings: string[];
    getLinkWarningLabel: (code: string) => string;
    loadingIterations: boolean;
    iterations: ProductIteration[];
    /** Filtered/merged list for iteration dropdown (e.g. by customer); full `iterations` kept for resolve. */
    iterationsForPicker: ProductIteration[];
    markIterationPickedByUser: () => void;
    currentStatus: RDTask['status'];
    handleInputChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => void;
    setFormDataByUser: React.Dispatch<React.SetStateAction<Partial<RDTask>>>;
    handlePersistSelectedEnvironment: (envAddress: string) => Promise<void>;
    selectedProductLine: ProductLine | undefined;
    selectedProductLineName: string;
    selectedIterationName: string;
    selectedAssignee: SalesMember | undefined;
    selectedAssigneeName: string;
    selectedBlockedByTaskLabel: string;
    readonlyCustomers: { id: string; name: string; logo: string }[];
    dueDateText: string;
    quickStatusSaving: RDTask['status'] | null;
    onQuickStatusChange: (next: RDTask['status']) => void;
    getStatusLabel: (status: RDTask['status']) => string;
    onReadonlyDetailContentClick: (e: React.MouseEvent<HTMLDivElement>) => void;
    isTicketDropdownOpen: boolean;
    setIsTicketDropdownOpen: React.Dispatch<React.SetStateAction<boolean>>;
    ticketDropdownRef: React.RefObject<HTMLDivElement | null>;
    handleTicketBulkSelection: (ticketIds: string[]) => Promise<void>;
    handleTicketSelection: (ticket: Ticket, isCurrentlySelected: boolean) => Promise<void>;
    followUps: RDTaskFollowUp[];
    loadingFollowUps: boolean;
    currentUserId?: string;
    currentUserRole?: string;
    openFollowUpDrawer: (followUp?: RDTaskFollowUp | null) => void;
    handleSaveFollowUp: (content: string, followUpId?: string) => Promise<void>;
    handleDeleteFollowUp: (followUpId: string) => void;
    handleFollowUpContentClick: (e: React.MouseEvent<HTMLDivElement>) => void;
    handleAttachmentsChange: (attachments: string[]) => Promise<void>;
    setPreviewFile: React.Dispatch<React.SetStateAction<{ url: string; name: string; type: string } | null>>;
    handleAttemptClose: () => void;
    handleSubmit: (e?: React.SyntheticEvent, skipProductDemandConfirm?: boolean) => Promise<void>;
    isSaving: boolean;
    productRequirementsForPicker: Array<{ id: string; title: string }>;
    loadingProductRequirementsForPicker: boolean;
    showProductRequirementPicker: boolean;
    productRequirementReadonlyLabel: string;
    assigneeAgents: VibeCodeAgentConfig[];
    assigneeSource: 'member' | 'agent';
    setAssigneeSource: (source: 'member' | 'agent') => void;
}

const RDTaskDrawerBody: React.FC<RDTaskDrawerBodyProps> = (props) => {
    const {
        t,
        navigate,
        projectProp,
        project,
        isDetailDrawer,
        activeTab,
        setActiveTab,
        activeDetailSubTab,
        setActiveDetailSubTab,
        currentDesignDocUrl,
        detailPanelTab,
        isEditing,
        formData,
        initialTask,
        members,
        customers,
        tickets,
        allTasks,
        childTasks,
        loadingChildTasks,
        productLineDropdownRef,
        productLines,
        loadingProductLines,
        isProductLineDropdownOpen,
        setIsProductLineDropdownOpen,
        markProductLinePickedByUser,
        clearProductLineSelection,
        productFeatures,
        qaModules,
        loadingQaModules,
        selectedPrdDoc,
        prdDocuments,
        activeLinkWarnings,
        getLinkWarningLabel,
        loadingIterations,
        iterations,
        iterationsForPicker,
        markIterationPickedByUser,
        currentStatus,
        handleInputChange,
        setFormDataByUser,
        handlePersistSelectedEnvironment,
        selectedProductLine,
        selectedProductLineName,
        selectedIterationName,
        selectedAssignee,
        selectedAssigneeName,
        selectedBlockedByTaskLabel,
        readonlyCustomers,
        dueDateText,
        quickStatusSaving,
        onQuickStatusChange,
        getStatusLabel,
        onReadonlyDetailContentClick,
        isTicketDropdownOpen,
        setIsTicketDropdownOpen,
        ticketDropdownRef,
        handleTicketBulkSelection,
        handleTicketSelection,
        followUps,
        loadingFollowUps,
        currentUserId,
        currentUserRole,
        openFollowUpDrawer,
        handleSaveFollowUp,
        handleDeleteFollowUp,
        handleFollowUpContentClick,
        handleAttachmentsChange,
        setPreviewFile,
        handleAttemptClose,
        handleSubmit,
        isSaving,
        productRequirementsForPicker,
        loadingProductRequirementsForPicker,
        showProductRequirementPicker,
        productRequirementReadonlyLabel,
        assigneeAgents,
        assigneeSource,
        setAssigneeSource
    } = props;

    const [newFollowUpContent, setNewFollowUpContent] = useState('');
    const [editingFollowUp, setEditingFollowUp] = useState<RDTaskFollowUp | null>(null);
    const [editFollowUpContent, setEditFollowUpContent] = useState('');
    const [savingFollowUp, setSavingFollowUp] = useState(false);
    const [followUpInputMode, setFollowUpInputMode] = useState<TodoFollowUpComposerMode>(readInitialFollowUpInputMode);
    const newFollowUpComposerRef = useRef<TodoFollowUpComposerHandle>(null);

    const mentionMembersForComposer: Member[] = React.useMemo(
        () => members.map(m => ({ id: m.id, name: m.name, avatarUrl: m.avatarUrl })),
        [members]
    );

    const handleCreateFollowUpInline = useCallback(async () => {
        if (!initialTask?.id) return;
        const content = newFollowUpContent.trim();
        if (!content || content === '<p></p>') return;
        setSavingFollowUp(true);
        try {
            await handleSaveFollowUp(content);
            setNewFollowUpContent('');
        } catch (e) {
            console.error(e);
        } finally {
            setSavingFollowUp(false);
        }
    }, [initialTask?.id, newFollowUpContent, handleSaveFollowUp]);

    const handleSaveEditFollowUpInline = useCallback(async () => {
        if (!editingFollowUp) return;
        const content = editFollowUpContent.trim();
        if (!content || content === '<p></p>') return;
        setSavingFollowUp(true);
        try {
            await handleSaveFollowUp(content, editingFollowUp.id);
            setEditingFollowUp(null);
            setEditFollowUpContent('');
        } catch (e) {
            console.error(e);
        } finally {
            setSavingFollowUp(false);
        }
    }, [editingFollowUp, editFollowUpContent, handleSaveFollowUp]);

    const startEditFollowUp = useCallback((fu: RDTaskFollowUp) => {
        setEditingFollowUp(fu);
        setEditFollowUpContent(fu.content || '');
    }, []);

    const activeDesignDocLabel =
        activeDetailSubTab !== 'OVERVIEW' ? t(DESIGN_DOC_TAB_LABEL_KEYS[activeDetailSubTab]) : '';

    return (
        <>
            {isDetailDrawer || activeTab === 'details' ? (
                <div className={isDetailDrawer ? 'flex-1 overflow-hidden p-4 md:p-5 bg-[#F4F5F7]' : 'flex-1 overflow-hidden bg-gray-50/50 p-6'}>
                    <div className={isDetailDrawer ? 'grid grid-cols-1 xl:grid-cols-5 gap-6 h-full' : 'h-full'}>
                        <div className={isDetailDrawer ? 'xl:col-span-3 h-full flex flex-col overflow-hidden' : 'h-full flex flex-col overflow-hidden'}>
                            <div className={isDetailDrawer ? 'flex flex-col h-full min-h-0 bg-white rounded-lg border border-[#DFE1E6] overflow-hidden' : 'flex flex-col h-full min-h-0 overflow-hidden'}>
                                {activeDetailSubTab !== 'OVERVIEW' ? (
                                    currentDesignDocUrl ? (
                                        <div className={`flex-1 min-h-0 bg-white overflow-hidden ${isDetailDrawer ? '' : 'rounded-xl border border-gray-200 shadow-sm'}`}>
                                            <iframe
                                                src={currentDesignDocUrl}
                                                className="w-full h-full"
                                                style={{ border: 'none' }}
                                                allow="clipboard-read; clipboard-write"
                                                title={activeDesignDocLabel}
                                            />
                                        </div>
                                    ) : (
                                        <div className={`flex-1 min-h-0 bg-white overflow-hidden flex items-center justify-center ${isDetailDrawer ? '' : 'rounded-xl border border-gray-200 shadow-sm'}`}>
                                            <div className="text-center text-gray-400 space-y-2">
                                                <FileText size={40} className="mx-auto text-gray-300" />
                                                <p className="text-sm">
                                                    {t('rdtask.drawer.designDoc.noLink').replace('{label}', activeDesignDocLabel)}
                                                </p>
                                            </div>
                                        </div>
                                    )
                                ) : (
                                    <form
                                        id="task-form"
                                        onSubmit={(e) => e.preventDefault()}
                                        className={isDetailDrawer ? 'flex-1 min-h-0 overflow-y-auto bg-white px-4 py-4 space-y-4' : 'flex-1 overflow-y-auto bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-6'}
                                        onKeyDown={(e) => {
                                            if (e.key === 'Enter' && (e.target as HTMLElement).tagName === 'INPUT') {
                                                e.preventDefault();
                                            }
                                        }}
                                    >
                                        {isDetailDrawer && !isEditing && (
                                            <RDTaskReadonlyDetails
                                                formData={formData}
                                                selectedPrdDoc={selectedPrdDoc}
                                                selectedProductLine={selectedProductLine}
                                                selectedProductLineName={selectedProductLineName}
                                                selectedIterationName={selectedIterationName}
                                                selectedAssignee={selectedAssignee}
                                                members={members}
                                                selectedAssigneeName={selectedAssigneeName}
                                                selectedBlockedByTaskLabel={selectedBlockedByTaskLabel}
                                                readonlyCustomers={readonlyCustomers}
                                                dueDateText={dueDateText}
                                                currentStatus={currentStatus}
                                                quickStatusOptions={QUICK_STATUS_OPTIONS}
                                                quickStatusSaving={quickStatusSaving}
                                                onQuickStatusChange={onQuickStatusChange}
                                                getStatusLabel={getStatusLabel}
                                                onReadonlyDetailContentClick={onReadonlyDetailContentClick}
                                                productRequirementReadonlyLabel={productRequirementReadonlyLabel}
                                            />
                                        )}
                                        <div className={isDetailDrawer && !isEditing ? 'hidden' : ''}>
                                            <RDTaskEditForm
                                                isDetailDrawer={isDetailDrawer}
                                                isEditing={isEditing}
                                                formData={formData}
                                                handleInputChange={handleInputChange}
                                                setFormDataByUser={setFormDataByUser}
                                                customers={customers}
                                                productLineDropdownRef={productLineDropdownRef}
                                                productLines={productLines}
                                                loadingProductLines={loadingProductLines}
                                                isProductLineDropdownOpen={isProductLineDropdownOpen}
                                                setIsProductLineDropdownOpen={setIsProductLineDropdownOpen}
                                                markProductLinePickedByUser={markProductLinePickedByUser}
                                                clearProductLineSelection={clearProductLineSelection}
                                                productFeatures={productFeatures}
                                                qaModules={qaModules}
                                                loadingQaModules={loadingQaModules}
                                                initialTask={initialTask}
                                                loadingIterations={loadingIterations}
                                                iterations={iterations}
                                                iterationsForPicker={iterationsForPicker}
                                                markIterationPickedByUser={markIterationPickedByUser}
                                                currentStatus={currentStatus}
                                                members={members}
                                                project={project}
                                                allTasks={allTasks}
                                                productRequirementsForPicker={productRequirementsForPicker}
                                                loadingProductRequirements={loadingProductRequirementsForPicker}
                                                showProductRequirementPicker={showProductRequirementPicker}
                                                assigneeAgents={assigneeAgents}
                                                assigneeSource={assigneeSource}
                                                setAssigneeSource={setAssigneeSource}
                                            />
                                        </div>
                                        {initialTask?.hasChildren && (
                                            <div className="mt-3 border-t border-[#DFE1E6] pt-4">
                                                <h3 className="text-[11px] font-medium uppercase tracking-[0.04em] text-[#6B778C] mb-2">{t('rdtask.drawer.subtasks')}</h3>
                                                {loadingChildTasks ? (
                                                    <div className="text-sm text-gray-500">{t('common.loadingGeneric')}</div>
                                                ) : childTasks.length === 0 ? (
                                                    <p className="text-sm text-gray-500">{t('rdtask.drawer.noSubtasks')}</p>
                                                ) : (
                                                    <ul className="space-y-2">
                                                        {childTasks.map((child) => {
                                                            const assignee = members.find((m) => String(m.id) === String(child.assignedTo));
                                                            const statusOption = ALL_TASK_STATUSES.find((s) => s.val === child.status);
                                                            const statusLabel = statusOption ? t(`rdtask.drawer.status.${statusOption.key}`) : child.status;
                                                            return (
                                                                <li
                                                                    key={child.id}
                                                                    className="group flex items-center gap-3 px-3 py-2 rounded-md bg-[#FAFBFC] border border-[#DFE1E6] hover:bg-[#F4F5F7] transition-colors cursor-pointer"
                                                                    onClick={() => navigate(`/rdprojects/tasks/${child.id}`)}
                                                                >
                                                                    <span className="font-medium text-[#172B4D] truncate flex-1">{child.title}</span>
                                                                    <span className={`inline-flex px-2 py-0.5 rounded-full border text-xs font-medium ${
                                                                        ['Closed', 'Rejected'].includes(child.status) ? 'bg-[#FFEBE6] text-[#BF2600] border-[#FFBDAD]' :
                                                                        ['Online', 'Deployed'].includes(child.status) ? 'bg-[#E3FCEF] text-[#006644] border-[#ABF5D1]' :
                                                                        ['Testing', 'Tested'].includes(child.status) ? 'bg-[#FFFAE6] text-[#974F0C] border-[#FFE380]' :
                                                                        'bg-[#DEEBFF] text-[#0747A6] border-[#B3D4FF]'
                                                                    }`}>
                                                                        {statusLabel}
                                                                    </span>
                                                                    {assignee && (
                                                                        <span className="min-w-0 max-w-[120px]">
                                                                            <UserNameAvatar
                                                                                name={assignee.name}
                                                                                avatarUrl={assignee.avatarUrl}
                                                                                avatarSize={16}
                                                                                className="min-w-0"
                                                                                textClassName="text-xs text-gray-500 truncate"
                                                                            />
                                                                        </span>
                                                                    )}
                                                                </li>
                                                            );
                                                        })}
                                                    </ul>
                                                )}
                                            </div>
                                        )}
                                    </form>
                                )}
                            </div>
                        </div>
                        {isDetailDrawer && (
                            <div className="xl:col-span-2 h-full bg-white rounded-xl border border-gray-200 shadow-sm flex flex-col overflow-hidden">
                                <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100 bg-gray-50 shrink-0">
                                    <div className="flex items-center gap-4 text-sm font-medium">
                                        <button
                                            type="button"
                                            onClick={() => setActiveTab('followup')}
                                            className={`pb-2 border-b-2 transition-colors ${detailPanelTab === 'followup' ? 'border-blue-600 text-blue-600' : 'border-transparent text-gray-500 hover:text-gray-700'}`}
                                        >
                                            {t('rdtask.drawer.tab.followups')}
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setActiveTab('attachments')}
                                            className={`pb-2 border-b-2 transition-colors ${detailPanelTab === 'attachments' ? 'border-blue-600 text-blue-600' : 'border-transparent text-gray-500 hover:text-gray-700'}`}
                                        >
                                            {t('rdtask.drawer.tab.attachments')}
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setActiveTab('tickets')}
                                            className={`pb-2 border-b-2 transition-colors ${detailPanelTab === 'tickets' ? 'border-purple-600 text-purple-600' : 'border-transparent text-gray-500 hover:text-gray-700'}`}
                                        >
                                            {t('rdtask.drawer.tab.tickets')}
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setActiveTab('environments')}
                                            className={`pb-2 border-b-2 transition-colors ${detailPanelTab === 'environments' ? 'border-emerald-600 text-emerald-600' : 'border-transparent text-gray-500 hover:text-gray-700'}`}
                                        >
                                            {t('rdtask.drawer.tab.environments')}
                                        </button>
                                    </div>
                                </div>
                                <div className="flex-1 flex flex-col overflow-hidden bg-gray-50">
                                    {detailPanelTab === 'tickets' ? (
                                        <div className="flex-1 overflow-y-auto p-4">
                                        <RDTaskTicketsPanel
                                            formData={formData}
                                            tickets={tickets}
                                            isEditing={isEditing}
                                            isTicketDropdownOpen={isTicketDropdownOpen}
                                            setIsTicketDropdownOpen={setIsTicketDropdownOpen}
                                            ticketDropdownRef={ticketDropdownRef}
                                            handleTicketBulkSelection={handleTicketBulkSelection}
                                            handleTicketSelection={handleTicketSelection}
                                            t={t}
                                            showTicketMeta={false}
                                            showSelectedTicketsLabel={false}
                                            emptyIconSize={28}
                                            wrapperClassName="bg-white p-4 rounded-xl border border-purple-200 shadow-sm"
                                        />
                                        </div>
                                    ) : detailPanelTab === 'followup' ? (
                                        <>
                                        <div className="flex-1 overflow-y-auto min-h-0 p-4 space-y-2">
                                            {loadingFollowUps ? (
                                                <div className="flex justify-center py-12 text-gray-500">
                                                    <Loader2 className="animate-spin" size={24} />
                                                </div>
                                            ) : followUps.length === 0 ? (
                                                <p className="text-sm text-gray-500 text-center py-8">
                                                    {t('rdtask.drawer.followup.noFollowups')}
                                                </p>
                                            ) : (
                                                <ul className="space-y-2">
                                                    {followUps.map((fu) => {
                                                        const canEditFu =
                                                            String(currentUserId) === String(fu.userId) || currentUserRole === 'Admin';
                                                        const fuName = fu.userName || t('rdtask.drawer.followup.unknownUser');
                                                        return (
                                                            <li key={fu.id} className="bg-white p-3 rounded-lg shadow-sm border border-gray-100 group">
                                                                {editingFollowUp?.id === fu.id ? (
                                                                    <TodoFollowUpComposer
                                                                        valueHtml={editFollowUpContent}
                                                                        onChangeHtml={setEditFollowUpContent}
                                                                        mode={followUpInputMode}
                                                                        onModeChange={setFollowUpInputMode}
                                                                        mentionMembers={mentionMembersForComposer}
                                                                        saving={savingFollowUp}
                                                                        variant="edit"
                                                                        onSubmit={() => void handleSaveEditFollowUpInline()}
                                                                        onCancel={() => { setEditingFollowUp(null); setEditFollowUpContent(''); }}
                                                                    />
                                                                ) : (
                                                                    <div className="flex items-start gap-2">
                                                                        <UserNameAvatar
                                                                            name={fuName}
                                                                            avatarUrl={fu.userAvatar}
                                                                            avatarSize={32}
                                                                            className="shrink-0 mt-0.5"
                                                                            textClassName="hidden"
                                                                        />
                                                                        <div className="min-w-0 flex-1 space-y-1">
                                                                            <div className="flex items-start justify-between gap-2">
                                                                                <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5">
                                                                                    <span className="text-sm font-medium text-gray-900">{fuName}</span>
                                                                                    <span className="text-xs text-gray-500 whitespace-nowrap">{fu.createdAt ? formatDateTimeShort(fu.createdAt) : ''}</span>
                                                                                </div>
                                                                                {canEditFu && (
                                                                                    <div className="flex shrink-0 gap-0.5">
                                                                                        <button type="button" onClick={() => startEditFollowUp(fu)} className="text-gray-400 hover:text-blue-600 opacity-0 group-hover:opacity-100 transition-all p-1" title={t('common.edit')}>
                                                                                            <Edit2 size={14} />
                                                                                        </button>
                                                                                        <button type="button" onClick={() => handleDeleteFollowUp(fu.id)} className="text-gray-400 hover:text-red-600 opacity-0 group-hover:opacity-100 transition-all p-1" title={t('common.delete')}>
                                                                                            <Trash2 size={14} />
                                                                                        </button>
                                                                                    </div>
                                                                                )}
                                                                            </div>
                                                                            {(() => {
                                                                                const activityData = parseActivityContent(fu.content || '');
                                                                                if (activityData) return <RDTaskActivityRenderer activity={activityData} />;
                                                                                return (
                                                                                    <div
                                                                                        className="min-w-0 max-w-full break-words text-sm leading-relaxed text-gray-700 [overflow-wrap:anywhere] prose prose-sm max-w-none [&_p]:m-0 [&_p:first-child]:mt-0 [&_img]:max-w-full [&_img]:cursor-zoom-in [&_.fu-mention]:font-medium"
                                                                                        onClick={handleFollowUpContentClick}
                                                                                        dangerouslySetInnerHTML={{ __html: fu.content || '' }}
                                                                                    />
                                                                                );
                                                                            })()}
                                                                        </div>
                                                                    </div>
                                                                )}
                                                            </li>
                                                        );
                                                    })}
                                                </ul>
                                            )}
                                        </div>
                                        <div className="shrink-0 border-t border-gray-200 p-3 bg-white shadow-[0_-4px_12px_-4px_rgba(0,0,0,0.06)]">
                                            <TodoFollowUpComposer
                                                ref={newFollowUpComposerRef}
                                                valueHtml={newFollowUpContent}
                                                onChangeHtml={setNewFollowUpContent}
                                                mode={followUpInputMode}
                                                onModeChange={(m) => {
                                                    setFollowUpInputMode(m);
                                                    try { localStorage.setItem(FOLLOWUP_INPUT_MODE_KEY, m); } catch { /* noop */ }
                                                }}
                                                mentionMembers={mentionMembersForComposer}
                                                saving={savingFollowUp}
                                                variant="new"
                                                onSubmit={() => void handleCreateFollowUpInline()}
                                            />
                                        </div>
                                        </>
                                    ) : detailPanelTab === 'environments' ? (
                                        <div className="flex-1 overflow-y-auto p-4">
                                        <RDTaskEnvironmentFields
                                            formData={formData}
                                            isEditing={isEditing}
                                            setFormDataByUser={setFormDataByUser}
                                            onPersistSelectedEnvironment={handlePersistSelectedEnvironment}
                                            onNavigateToQaEnvironment={() => navigate('/qa?tab=environment')}
                                        />
                                        </div>
                                    ) : (
                                        <div className="flex-1 overflow-y-auto p-4">
                                        <AttachmentManager
                                            attachments={formData.attachments || []}
                                            onAttachmentsChange={handleAttachmentsChange}
                                            readOnly={!isEditing}
                                            onPreview={(file) => setPreviewFile(file)}
                                            labels={{
                                                title: t('rdtask.drawer.tab.attachments'),
                                                uploading: t('rdtask.drawer.uploading'),
                                                addFile: t('rdtask.drawer.addFile'),
                                                supportPaste: t('rdtask.drawer.supportPaste'),
                                                newFile: t('rdtask.drawer.newFile'),
                                                noAttachments: t('rdtask.drawer.noAttachments'),
                                                preview: t('rdtask.drawer.preview'),
                                                download: t('rdtask.drawer.download'),
                                                remove: t('rdtask.drawer.remove')
                                            }}
                                        />
                                        </div>
                                    )}
                                </div>
                            </div>
                        )}
                    </div>
                </div>
            ) : activeTab === 'tickets' ? (
                <div className="flex-1 overflow-y-auto p-6 bg-gray-50/50">
                    <RDTaskTicketsPanel
                        formData={formData}
                        tickets={tickets}
                        isEditing={isEditing}
                        isTicketDropdownOpen={isTicketDropdownOpen}
                        setIsTicketDropdownOpen={setIsTicketDropdownOpen}
                        ticketDropdownRef={ticketDropdownRef}
                        handleTicketBulkSelection={handleTicketBulkSelection}
                        handleTicketSelection={handleTicketSelection}
                        t={t}
                        showTicketMeta={true}
                        showSelectedTicketsLabel={true}
                        emptyIconSize={32}
                        wrapperClassName="bg-white p-5 rounded-xl border border-purple-200 shadow-sm"
                    />
                </div>
            ) : activeTab === 'followup' ? (
                <div className="flex-1 flex flex-col bg-gray-50/50 overflow-hidden">
                    <div className="px-4 py-3 border-b border-gray-100 bg-gray-50 shrink-0">
                        <h3 className="text-sm font-semibold text-gray-800 flex items-center gap-2">
                            <MessageSquare size={16} className="text-blue-600 shrink-0" />
                            {t('rdtask.drawer.tab.followups')}
                        </h3>
                    </div>
                    <div className="flex-1 overflow-y-auto min-h-0 p-4 space-y-3 bg-gray-50">
                        {loadingFollowUps ? (
                            <div className="flex justify-center py-12 text-gray-500">
                                <Loader2 className="animate-spin" size={24} />
                            </div>
                        ) : followUps.length === 0 ? (
                            <p className="text-sm text-gray-500 text-center py-8">
                                {t('rdtask.drawer.followup.noFollowups')}
                            </p>
                        ) : (
                            <ul className="space-y-2">
                                {followUps.map((fu) => {
                                    const canEditFu =
                                        String(currentUserId) === String(fu.userId) || currentUserRole === 'Admin';
                                    const fuName = fu.userName || t('rdtask.drawer.followup.unknownUser');
                                    return (
                                        <li
                                            key={fu.id}
                                            className="bg-white p-3 rounded-lg shadow-sm border border-gray-100 group"
                                        >
                                            {editingFollowUp?.id === fu.id ? (
                                                <TodoFollowUpComposer
                                                    valueHtml={editFollowUpContent}
                                                    onChangeHtml={setEditFollowUpContent}
                                                    mode={followUpInputMode}
                                                    onModeChange={setFollowUpInputMode}
                                                    mentionMembers={mentionMembersForComposer}
                                                    saving={savingFollowUp}
                                                    variant="edit"
                                                    onSubmit={() => void handleSaveEditFollowUpInline()}
                                                    onCancel={() => {
                                                        setEditingFollowUp(null);
                                                        setEditFollowUpContent('');
                                                    }}
                                                />
                                            ) : (
                                                <>
                                                    <div className="flex items-start gap-2">
                                                        <UserNameAvatar
                                                            name={fuName}
                                                            avatarUrl={fu.userAvatar}
                                                            avatarSize={32}
                                                            className="shrink-0 mt-0.5"
                                                            textClassName="hidden"
                                                        />
                                                        <div className="min-w-0 flex-1 space-y-1">
                                                            <div className="flex items-start justify-between gap-2">
                                                                <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5">
                                                                    <span className="text-sm font-medium text-gray-900">{fuName}</span>
                                                                    <span className="text-xs text-gray-500 whitespace-nowrap">
                                                                        {fu.createdAt ? formatDateTimeShort(fu.createdAt) : ''}
                                                                    </span>
                                                                </div>
                                                                {canEditFu && (
                                                                    <div className="flex shrink-0 gap-0.5">
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => startEditFollowUp(fu)}
                                                                            className="text-gray-400 hover:text-blue-600 opacity-0 group-hover:opacity-100 transition-all p-1"
                                                                            title={t('common.edit')}
                                                                        >
                                                                            <Edit2 size={14} />
                                                                        </button>
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => handleDeleteFollowUp(fu.id)}
                                                                            className="text-gray-400 hover:text-red-600 opacity-0 group-hover:opacity-100 transition-all p-1"
                                                                            title={t('common.delete')}
                                                                        >
                                                                            <Trash2 size={14} />
                                                                        </button>
                                                                    </div>
                                                                )}
                                                            </div>
                                                            {(() => {
                                                                const activityData = parseActivityContent(fu.content || '');
                                                                if (activityData) return <RDTaskActivityRenderer activity={activityData} />;
                                                                return (
                                                                    <div
                                                                        className="min-w-0 max-w-full break-words text-sm leading-relaxed text-gray-700 [overflow-wrap:anywhere] prose prose-sm max-w-none [&_p]:m-0 [&_p:first-child]:mt-0 [&_img]:max-w-full [&_.fu-mention]:font-medium"
                                                                        onClick={handleFollowUpContentClick}
                                                                        dangerouslySetInnerHTML={{ __html: fu.content || '' }}
                                                                    />
                                                                );
                                                            })()}
                                                        </div>
                                                    </div>
                                                </>
                                            )}
                                        </li>
                                    );
                                })}
                            </ul>
                        )}
                    </div>
                    <div className="shrink-0 border-t border-gray-200 p-4 bg-white shadow-[0_-4px_12px_-4px_rgba(0,0,0,0.06)]">
                        <TodoFollowUpComposer
                            ref={newFollowUpComposerRef}
                            valueHtml={newFollowUpContent}
                            onChangeHtml={setNewFollowUpContent}
                            mode={followUpInputMode}
                            onModeChange={(m) => {
                                setFollowUpInputMode(m);
                                try { localStorage.setItem(FOLLOWUP_INPUT_MODE_KEY, m); } catch { /* noop */ }
                            }}
                            mentionMembers={mentionMembersForComposer}
                            saving={savingFollowUp}
                            variant="new"
                            onSubmit={() => void handleCreateFollowUpInline()}
                        />
                    </div>
                </div>
            ) : activeTab === 'environments' ? (
                <div className="flex-1 overflow-y-auto p-6 bg-gray-50/50">
                    <RDTaskEnvironmentFields
                        formData={formData}
                        isEditing={isEditing}
                        setFormDataByUser={setFormDataByUser}
                        onPersistSelectedEnvironment={handlePersistSelectedEnvironment}
                        onNavigateToQaEnvironment={() => navigate('/qa?tab=environment')}
                    />
                </div>
            ) : (
                <div className="flex-1 overflow-y-auto p-6 space-y-6 bg-gray-50/50">
                    <AttachmentManager
                        attachments={formData.attachments || []}
                        onAttachmentsChange={handleAttachmentsChange}
                        readOnly={!isEditing}
                        onPreview={(file) => setPreviewFile(file)}
                        labels={{
                            title: t('rdtask.drawer.tab.attachments'),
                            uploading: t('rdtask.drawer.uploading'),
                            addFile: t('rdtask.drawer.addFile'),
                            supportPaste: t('rdtask.drawer.supportPaste'),
                            newFile: t('rdtask.drawer.newFile'),
                            noAttachments: t('rdtask.drawer.noAttachments'),
                            preview: t('rdtask.drawer.preview'),
                            download: t('rdtask.drawer.download'),
                            remove: t('rdtask.drawer.remove')
                        }}
                    />
                </div>
            )}

            {!isDetailDrawer && (
                <div className="p-6 border-t border-gray-100 bg-gray-50 flex justify-end items-center gap-3">
                    <button
                        type="button"
                        onClick={handleAttemptClose}
                        className="px-6 py-2 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-100 transition-colors font-medium"
                    >
                        {t('rdtask.drawer.cancel')}
                    </button>
                    <button
                        type="button"
                        onClick={() => void handleSubmit()}
                        disabled={isSaving}
                        className="px-6 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors font-medium shadow-sm flex items-center gap-2 disabled:opacity-50"
                    >
                        {isSaving ? t('rdtask.drawer.saving') : <><Save size={18} /> {t('rdtask.drawer.save')}</>}
                    </button>
                </div>
            )}
        </>
    );
};

export default RDTaskDrawerBody;
