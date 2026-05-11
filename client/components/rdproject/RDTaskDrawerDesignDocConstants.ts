/** Design-doc sub-tabs for full-page RD task detail (left column). */

export type DesignDocType =
    | 'PRD_DESIGN'
    | 'FRONTEND_DESIGN'
    | 'BACKEND_DESIGN'
    | 'TEST_CASE'
    | 'BUSINESS_FLOW'
    | 'DB_DESIGN';

export interface RDTaskDesignDoc {
    id: number;
    taskId: string;
    docType: string;
    docUrl: string;
}

/** Translation keys: `t(DESIGN_DOC_TAB_LABEL_KEYS[id])` */
export const DESIGN_DOC_TAB_LABEL_KEYS: Record<DesignDocType, string> = {
    PRD_DESIGN: 'rdtask.drawer.designDoc.prdDesign',
    FRONTEND_DESIGN: 'rdtask.drawer.designDoc.frontendDesign',
    BACKEND_DESIGN: 'rdtask.drawer.designDoc.backendDesign',
    TEST_CASE: 'rdtask.drawer.designDoc.testCase',
    BUSINESS_FLOW: 'rdtask.drawer.designDoc.businessFlow',
    DB_DESIGN: 'rdtask.drawer.designDoc.dbDesign'
};

/** Tab order follows key order in `DESIGN_DOC_TAB_LABEL_KEYS` (single source of truth). */
export const ALL_DESIGN_DOC_TAB_IDS = Object.keys(DESIGN_DOC_TAB_LABEL_KEYS) as DesignDocType[];
