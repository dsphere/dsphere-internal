import React, { forwardRef, useImperativeHandle } from 'react';
import { createPortal } from 'react-dom';
import UiButton from '../uicontrols/UiButton';
import { StandardDrawer } from '../uicontrols';
import RDTaskDrawerHeader from './RDTaskDrawerHeader';
import RDTaskDrawerBody from './RDTaskDrawerBody';
import RDTaskDrawerPortals from './RDTaskDrawerPortals';
import type { RDTaskDrawerHandle, RDTaskDrawerProps } from './RDTaskDrawer.types';
import { useRDTaskDrawer } from './useRDTaskDrawer';

interface RDTaskDrawerComponentProps extends RDTaskDrawerProps {}

/**
 * @param props - RDTaskDrawerProps
 */
const RDTaskDrawer = forwardRef<RDTaskDrawerHandle, RDTaskDrawerProps>(function RDTaskDrawer(props: RDTaskDrawerComponentProps, ref) {
    const d = useRDTaskDrawer(props);

    useImperativeHandle(ref, () => ({
        openWorkflowDispatch: () => { void d.handleDispatchWorkflow(); },
        openWorkflowDispatchWithTask: (task) => { void d.openWorkflowDispatchWithTask(task); },
    }), [d.handleDispatchWorkflow, d.openWorkflowDispatchWithTask]);

    const portals = (
        <RDTaskDrawerPortals
            t={d.t}
            navigate={d.navigate}
            initialTask={d.initialTask}
            isDispatchPromptModalOpen={d.isDispatchPromptModalOpen}
            setIsDispatchPromptModalOpen={d.setIsDispatchPromptModalOpen}
            isDispatchingRdtask={d.isDispatchingRdtask}
            isDispatchPromptLoading={d.isDispatchPromptLoading}
            dispatchPromptResolvedProductLine={d.dispatchPromptResolvedProductLine}
            dispatchPromptProductLineName={d.dispatchPromptProductLineName}
            dispatchPromptHasAiProperty={d.dispatchPromptHasAiProperty}
            dispatchPromptModelSelectorRef={d.dispatchPromptModelSelectorRef}
            showDispatchPromptModelSelector={d.showDispatchPromptModelSelector}
            setShowDispatchPromptModelSelector={d.setShowDispatchPromptModelSelector}
            dispatchPromptAvailableModels={d.dispatchPromptAvailableModels}
            dispatchPromptActiveModel={d.dispatchPromptActiveModel}
            setDispatchPromptActiveModel={d.setDispatchPromptActiveModel}
            dispatchPromptUsedProvider={d.dispatchPromptUsedProvider}
            dispatchPromptUsedModelName={d.dispatchPromptUsedModelName}
            dispatchPromptError={d.dispatchPromptError}
            dispatchPromptText={d.dispatchPromptText}
            setDispatchPromptText={d.setDispatchPromptText}
            dispatchPromptChineseError={d.dispatchPromptChineseError}
            dispatchPromptChineseText={d.dispatchPromptChineseText}
            handleRegenerateDispatchPrompt={d.handleRegenerateDispatchPrompt}
            handleConfirmDispatchWithPrompt={d.handleConfirmDispatchWithPrompt}
            isDeleteConfirmOpen={d.isDeleteConfirmOpen}
            setIsDeleteConfirmOpen={d.setIsDeleteConfirmOpen}
            confirmDelete={d.confirmDelete}
            confirmOpen={d.confirmOpen}
            setConfirmOpen={d.setConfirmOpen}
            confirmAction={d.confirmAction}
            confirmMessage={d.confirmMessage}
            errorConfirmOpen={d.errorConfirmOpen}
            setErrorConfirmOpen={d.setErrorConfirmOpen}
            errorConfirmMessage={d.errorConfirmMessage}
            isUnsavedConfirmOpen={d.isUnsavedConfirmOpen}
            setIsUnsavedConfirmOpen={d.setIsUnsavedConfirmOpen}
            handleConfirmDiscardChanges={d.handleConfirmDiscardChanges}
            isRestoreDraftConfirmOpen={d.isRestoreDraftConfirmOpen}
            handleRestoreDraft={d.handleRestoreDraft}
            handleSkipRestoreDraft={d.handleSkipRestoreDraft}
            isProductDemandCreateConfirmOpen={d.isProductDemandCreateConfirmOpen}
            setIsProductDemandCreateConfirmOpen={d.setIsProductDemandCreateConfirmOpen}
            handleConfirmProductDemandCreate={d.handleConfirmProductDemandCreate}
            previewFile={d.previewFile}
            setPreviewFile={d.setPreviewFile}
            isConvertToCustomerqaOpen={d.isConvertToCustomerqaOpen}
            setIsConvertToCustomerqaOpen={d.setIsConvertToCustomerqaOpen}
            convertTaskPayload={d.convertTaskPayload}
            isFollowUpDrawerOpen={d.isFollowUpDrawerOpen}
            setIsFollowUpDrawerOpen={d.setIsFollowUpDrawerOpen}
            editingFollowUp={d.editingFollowUp}
            handleSaveFollowUp={d.handleSaveFollowUp}
            isWorkflowModalOpen={d.isWorkflowModalOpen}
            setIsWorkflowModalOpen={d.setIsWorkflowModalOpen}
            workflowPromptText={d.workflowPromptText}
            setWorkflowPromptText={d.setWorkflowPromptText}
            workflowPromptError={d.workflowPromptError}
            workflowProductLineName={d.workflowProductLineName}
            workflowProductLineLogoUrl={d.workflowResolvedProductLine?.logoUrl || ''}
            workflowFlowTemplate={d.workflowFlowTemplate}
            setWorkflowFlowTemplate={d.setWorkflowFlowTemplate}
            workflowCustomSteps={d.workflowCustomSteps}
            setWorkflowCustomSteps={d.setWorkflowCustomSteps}
            workflowCommand={d.workflowCommand}
            setWorkflowCommand={d.setWorkflowCommand}
            handleConfirmDispatchWorkflow={d.handleConfirmDispatchWorkflow}
            handleConfirmDispatchWorkflowLocal={d.handleConfirmDispatchWorkflowLocal}
            handleDispatchAgenticWorkspaceFromWorkflow={d.handleDispatchAgenticWorkspaceFromWorkflow}
            isCreatingAgenticWorkspaceFromWorkflow={d.isCreatingAgenticWorkspaceFromWorkflow}
            workflowAgenticWorkspaceMode={d.workflowAgenticWorkspaceMode}
            setWorkflowAgenticWorkspaceMode={d.setWorkflowAgenticWorkspaceMode}
            workflowExistingAgenticWorkspaces={d.workflowExistingAgenticWorkspaces}
            workflowSelectedAgenticWorkspaceId={d.workflowSelectedAgenticWorkspaceId}
            setWorkflowSelectedAgenticWorkspaceId={d.setWorkflowSelectedAgenticWorkspaceId}
            workflowAgenticWorkspaceLoading={d.workflowAgenticWorkspaceLoading}
            workflowAgenticWorkspaceLoadError={d.workflowAgenticWorkspaceLoadError}
            workflowAgenticWorkspaceSelectionError={d.workflowAgenticWorkspaceSelectionError}
            ALL_STEPS={d.ALL_STEPS}
            STEP_GROUP_KEYS={d.STEP_GROUP_KEYS}
            FLOW_TEMPLATES={d.FLOW_TEMPLATES}
        />
    );

    if (!props.isOpen && !d.isWorkflowModalOpen) {
        return null;
    }

    const drawerWidthClass = props.widthClass || (d.isDetailDrawer
        ? `left-0 top-0 ${d.isSidebarCollapsed ? 'md:left-20' : 'md:left-64'} w-auto`
        : 'WideDrawerWidth');

    const taskDrawer = props.isOpen ? (
        <StandardDrawer
            isOpen
            onClose={d.handleAttemptClose}
            title="\u00A0"
            widthClass={drawerWidthClass}
            zIndexClass="z-50"
            backdropZIndexClass="z-40"
            headerOverride={(
                <RDTaskDrawerHeader
                    isDetailDrawer={d.isDetailDrawer}
                    isHeaderTitleEditing={d.isHeaderTitleEditing}
                    setIsHeaderTitleEditing={d.setIsHeaderTitleEditing}
                    headerTitleInputRef={d.headerTitleInputRef}
                    title={String(d.formData.title || '')}
                    onTitleChange={(value) => d.setFormDataByUser((prev) => ({ ...prev, title: value }))}
                    onTitleBlur={d.handleHeaderTitleBlur}
                    onTitleKeyDown={d.handleHeaderTitleKeyDown}
                    category={String(d.formData.category || 'Issue')}
                    onCategoryChange={(value) => d.setFormDataByUser((prev) => ({ ...prev, category: value as any }))}
                    projectName={d.project.name}
                    showIteration={d.hasIteration}
                    iterationName={d.selectedIterationName}
                    isAutoSaving={d.isAutoSaving}
                    isEditing={d.isEditing}
                    onCancelEdit={() => {
                        if (props.closeDrawerOnCancelEdit) {
                            d.handleAttemptClose();
                            return;
                        }
                        void (async () => {
                            await d.flushPendingAutosave();
                            d.setIsHeaderTitleEditing(false);
                            d.setIsEditing(false);
                        })();
                    }}
                    onEditClick={() => {
                        d.setIsHeaderTitleEditing(false);
                        d.setIsEditing(true);
                    }}
                    canDelete={Boolean(d.onDelete)}
                    canConvertToCustomerqa={Boolean(d.initialTask)}
                    isMoreActionsOpen={d.isMoreActionsOpen}
                    onToggleMoreActions={() => d.setIsMoreActionsOpen((prev) => !prev)}
                    onConvertToCustomerqa={() => {
                        d.setIsMoreActionsOpen(false);
                        d.setIsConvertToCustomerqaOpen(true);
                    }}
                    onDispatchRdtask={() => { void d.handleDispatchRdtask(); }}
                    onDispatchWorkflow={() => { void d.handleDispatchWorkflow(); }}
                    onDeleteClick={() => {
                        d.setIsMoreActionsOpen(false);
                        d.handleDelete();
                    }}
                    moreActionsRef={d.moreActionsRef}
                    onClose={d.handleAttemptClose}
                    activeTab={d.activeTab}
                    setActiveTab={d.setActiveTab}
                    ticketCount={d.formData.ticketIds?.length || 0}
                    attachmentCount={d.formData.attachments?.length || 0}
                    canOpenFollowups={Boolean(d.initialTask)}
                    canDispatchRdtask={Boolean(d.initialTask)}
                    isDispatchingRdtask={d.isDispatchingRdtask}
                    hasCursorBranch={Boolean((d.initialTask as any)?.cursorBranch || (d.initialTask as any)?.cursor_branch)}
                    cursorBranchName={String((d.initialTask as any)?.cursorBranch || (d.initialTask as any)?.cursor_branch || '')}
                    isOpeningCursor={d.isOpeningCursor}
                    onOpenCursor={() => { void d.handleOpenCursor(); }}
                    canConvertIssueToProductDemand={
                        Boolean(d.initialTask)
                        && ['issue', 'application issue'].includes(
                            String(d.formData.category || d.initialTask?.category || '').trim().toLowerCase()
                        )
                    }
                    isConvertingIssueToProductDemand={d.isConvertingIssueToProductDemand}
                    onConvertIssueToProductDemand={() => {
                        d.setIsMoreActionsOpen(false);
                        void d.handleConvertIssueToProductDemand();
                    }}
                    onCreateSubtask={d.initialTask?.id && d.onCreateSubtask ? () => d.onCreateSubtask!(d.initialTask!.id!) : undefined}
                />
            )}
            contentClassName="flex min-h-0 flex-1 flex-col overflow-hidden p-0 bg-transparent"
        >
            {d.remoteStaleBanner && d.initialTask ? (
                <div className="shrink-0 px-4 py-2.5 bg-amber-50 border-b border-amber-200 flex flex-wrap items-center justify-between gap-2 text-sm text-amber-900">
                    <span>{d.t('rdtask.drawer.remoteUpdatedBanner')}</span>
                    <UiButton
                        type="button"
                        className="shrink-0 px-3 py-1 rounded-lg bg-amber-600 text-white text-xs font-medium hover:bg-amber-700"
                        onClick={() => { void d.handleLoadRemoteTaskLatest(); }}
                    >
                        {d.t('rdtask.drawer.loadLatest')}
                    </UiButton>
                </div>
            ) : null}

            <RDTaskDrawerBody
                t={d.t}
                navigate={d.navigate}
                projectProp={d.projectProp}
                project={d.project}
                isDetailDrawer={d.isDetailDrawer}
                activeTab={d.activeTab}
                setActiveTab={d.setActiveTab}
                activeDetailSubTab={d.activeDetailSubTab}
                setActiveDetailSubTab={d.setActiveDetailSubTab}
                currentDesignDocUrl={d.currentDesignDocUrl}
                detailPanelTab={d.detailPanelTab}
                isEditing={d.isEditing}
                formData={d.formData}
                initialTask={d.initialTask}
                members={d.members}
                customers={d.customers}
                tickets={d.tickets}
                allTasks={d.allTasks}
                childTasks={d.childTasks}
                loadingChildTasks={d.loadingChildTasks}
                productLineDropdownRef={d.productLineDropdownRef}
                productLines={d.productLines}
                loadingProductLines={d.loadingProductLines}
                isProductLineDropdownOpen={d.isProductLineDropdownOpen}
                setIsProductLineDropdownOpen={d.setIsProductLineDropdownOpen}
                markProductLinePickedByUser={d.markProductLinePickedByUser}
                clearProductLineSelection={d.clearProductLineSelection}
                productFeatures={d.productFeatures}
                qaModules={d.qaModules}
                loadingQaModules={d.loadingQaModules}
                selectedPrdDoc={d.selectedPrdDoc}
                prdDocuments={d.prdDocuments}
                activeLinkWarnings={d.activeLinkWarnings}
                getLinkWarningLabel={d.getLinkWarningLabel}
                loadingIterations={d.loadingIterations}
                iterations={d.iterations}
                iterationsForPicker={d.iterationsForPicker}
                markIterationPickedByUser={d.markIterationPickedByUser}
                currentStatus={d.currentStatus}
                handleInputChange={d.handleInputChange}
                setFormDataByUser={d.setFormDataByUser}
                handlePersistSelectedEnvironment={d.handlePersistSelectedEnvironment}
                selectedProductLine={d.selectedProductLine}
                selectedProductLineName={d.selectedProductLineName}
                selectedIterationName={d.selectedIterationName}
                selectedAssignee={d.selectedAssignee}
                selectedAssigneeName={d.selectedAssigneeName}
                selectedBlockedByTaskLabel={d.selectedBlockedByTaskLabel}
                readonlyCustomers={d.readonlyCustomers}
                dueDateText={d.dueDateText}
                quickStatusSaving={d.quickStatusSaving}
                onQuickStatusChange={d.handleQuickStatusChange}
                getStatusLabel={d.getStatusLabel}
                onReadonlyDetailContentClick={d.handleReadonlyDetailContentClick}
                isTicketDropdownOpen={d.isTicketDropdownOpen}
                setIsTicketDropdownOpen={d.setIsTicketDropdownOpen}
                ticketDropdownRef={d.ticketDropdownRef}
                handleTicketBulkSelection={d.handleTicketBulkSelection}
                handleTicketSelection={d.handleTicketSelection}
                followUps={d.followUps}
                loadingFollowUps={d.loadingFollowUps}
                currentUserId={d.user?.id}
                currentUserRole={d.user?.role}
                openFollowUpDrawer={d.openFollowUpDrawer}
                handleSaveFollowUp={d.handleSaveFollowUp}
                handleDeleteFollowUp={d.handleDeleteFollowUp}
                handleFollowUpContentClick={d.handleFollowUpContentClick}
                handleAttachmentsChange={d.handleAttachmentsChange}
                setPreviewFile={d.setPreviewFile}
                handleAttemptClose={d.handleAttemptClose}
                handleSubmit={d.handleSubmit}
                isSaving={d.isSaving}
                productRequirementsForPicker={d.productRequirementsForPicker}
                loadingProductRequirementsForPicker={d.loadingProductRequirementsForPicker}
                showProductRequirementPicker={d.needsProductRequirementPicker}
                productRequirementReadonlyLabel={d.productRequirementReadonlyLabel}
                assigneeAgents={d.assigneeAgents}
                assigneeSource={d.assigneeSource}
                setAssigneeSource={d.setAssigneeSource}
            />
        </StandardDrawer>
    ) : null;

    return (
        <>
            {taskDrawer}
            {typeof document !== 'undefined' ? createPortal(portals, document.body) : null}
        </>
    );
});

export default RDTaskDrawer;
