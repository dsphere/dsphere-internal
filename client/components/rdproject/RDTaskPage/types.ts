import type { RDProject, RDTask, SalesMember } from '../../../types';

export interface RDTaskPageProps {
    project?: RDProject;
    /** Optional preloaded roster; when omitted or empty, members load via directory endpoints (not full `/members`). */
    members?: SalesMember[];
    onBack?: () => void;
    projects?: RDProject[];
}

export interface RDTaskImportPreviewRow {
    rowNumber: number;
    title: string;
    creatorName: string;
    assigneeName: string;
    customerNames: string[];
    unresolvedCreator: boolean;
    unresolvedAssignee: boolean;
    unresolvedCustomers: string[];
    payload: Partial<RDTask>;
}

export interface ParsedImportRow {
    rowNumber: number;
    title: string;
    creatorName: string;
    assigneeName: string;
    customerNames: string[];
    description: string;
}

/** Task table column config (align with ProductRequirementsList pattern). */
export interface RDTaskTableColumnDef {
    readonly id: string;
    readonly labelKey: string;
    readonly minWidth: number;
    readonly maxWidth?: number;
}

export type RDTaskTableColumnId =
    | 'taskNo'
    | 'title'
    | 'customers'
    | 'category'
    | 'productLine'
    | 'iteration'
    | 'createdAndAssignee'
    | 'priority'
    | 'createdAt'
    | 'status'
    | 'cursorBranch'
    | 'workflowProgress'
    | 'updatedAt';

export type RDTaskGroupBy =
    | 'none'
    | 'category'
    | 'productLine'
    | 'iteration'
    | 'customer'
    | 'createdBy'
    | 'assignee'
    | 'priority'
    | 'status';
