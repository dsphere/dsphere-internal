export const SOURCE_FILTER_OPTIONS = ['Internal', 'Sales Project', 'Ticket', 'RDProject', 'Customer Request'] as const;

export interface Requirement {
    id: string;
    title: string;
    description?: string;
    priority: 'Low' | 'Medium' | 'High' | 'Critical';
    status: 'Pending' | 'In Progress' | 'Completed' | 'Cancelled';
    source?: string;
    expectedDeliveryDate?: string;
    expected_delivery_date?: string;
    createdAt: string;
    createdBy: string;
    createdByName?: string;
    productManagerId?: string | null;
    productManagerName?: string | null;
    productManagerAvatarUrl?: string | null;
    projectId: string;
    projectName?: string;
    customerIds?: string[];
    customerNames?: string[];
    customers?: Array<{ id: string; name: string; logoUrl?: string }>;
    productLineIds?: string[];
    productLineNames?: string[];
    productLines?: Array<{ id: string; name: string; logoUrl?: string }>;
    featureNames?: string[];
    ticketId?: string;
    ticketTitle?: string;
    ticketIds?: string[];
    iterationIds?: string[];
    prdId?: string;
    prdName?: string;
    linkWarnings?: string[];
    cursorBranch?: string;
    cursor_branch?: string;
    prdStatus?: string | null;
    prd_status?: string | null;
    prdLink?: string | null;
    prd_link?: string | null;
}

export interface PRDDocument {
    id: string;
    name: string;
    file_path?: string;
    version?: string;
    ownerName?: string;
    ownerAvatarUrl?: string;
    status?: 'Draft' | 'Evaluating' | 'Approved' | 'Rejected';
    risk_evaluation?: string;
    updated_at?: string;
}

export interface PRDEvaluationModalState {
    id: string;
    name: string;
    version?: string;
    status?: 'Draft' | 'Evaluating' | 'Approved' | 'Rejected';
    riskEvaluation?: string;
}

export interface ParsedRiskReport {
    model?: string;
    promptVersion?: string;
    confidence?: number;
    overallRisk?: string;
    topRisks: string[];
    mitigations: string[];
    compliance: string[];
    decision?: string;
    rawBody: string;
}

export type RequirementDetailTab = 'OVERVIEW' | 'DESCRIPTION' | 'LINKS' | 'ITERATIONS' | 'PRODUCT_DESIGN' | 'TECHNICAL_SOLUTION';
export type AiArtifactKind = 'PRODUCT_DESIGN' | 'TECHNICAL_SOLUTION';

export interface RequirementAiArtifacts {
    productDesign?: string;
    technicalSolution?: string;
}

export const ensureHtml = (content: string) => {
    if (!content) return '';
    const trimmed = content.trim();
    if (/<[a-z][\s\S]*>/i.test(trimmed)) return trimmed;
    return trimmed
        .split('\n')
        .map(line => line.trim().length > 0 ? `<p>${line}</p>` : '<p></p>')
        .join('');
};
