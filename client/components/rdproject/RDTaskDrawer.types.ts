import type { Customer, RDProject, RDTask, SalesMember, Ticket } from '../../types';

export type RDTaskDrawerTab = 'details' | 'tickets' | 'followup' | 'attachments' | 'environments';

/** Imperative actions for hosts that render a companion control (e.g. iteration task list toolbar). */
export type RDTaskDrawerHandle = {
    openWorkflowDispatch: () => void | Promise<void>;
    /** Open workflow modal using a synthetic task (e.g. iteration list bundle) without opening the drawer. */
    openWorkflowDispatchWithTask: (task: RDTask) => void | Promise<void>;
};

export interface RDTaskDrawerProps {
    isOpen: boolean;
    onClose: () => void;
    project?: RDProject;
    projects?: RDProject[];
    initialTask: RDTask | null;
    members: SalesMember[];
    customers: Customer[];
    tickets: Ticket[];
    onSave: (task: RDTask) => void;
    onDelete?: (taskId: string) => void;
    initialTab?: RDTaskDrawerTab;
    prefilledCustomerIds?: string[];
    prefilledProductLineId?: string;
    /** True when opening from sales project (ProjectDrawer RD tasks): customer + product are fixed; skip workbench auto-default. */
    prefillFromSalesProject?: boolean;
    defaultIterationId?: string;
    /**
     * 产研工作台顶栏选中迭代时，新建任务预填：仍写入 `productRequirementId` 等同字段路径，
     * 此处提供该迭代对应的产品线与客户（来自 `ProductIteration`）。
     */
    workbenchNewTaskPrefill?: {
        iterationId: string;
        productLineId?: string;
        customerIds?: string[];
    };
    defaultParentId?: string;
    tabParamName?: string;
    allTasks?: RDTask[];
    onCreateSubtask?: (parentTaskId: string) => void;
    /** When true, clicking header "Close" in edit mode closes whole drawer instead of only exiting edit mode. */
    closeDrawerOnCancelEdit?: boolean;
    /** Optional panel width class override (e.g. `ExtraWideDrawerWidth`). */
    widthClass?: string;
    /**
     * When set, called while the drawer is open so the parent can load tickets scoped to
     * the task’s customers / linked ticket ids (avoids `GET /tickets` on the list page).
     */
    loadTicketsForTaskPicker?: (scope: { customerIds: string[]; ticketIds: string[] }) => void | Promise<void>;
}
