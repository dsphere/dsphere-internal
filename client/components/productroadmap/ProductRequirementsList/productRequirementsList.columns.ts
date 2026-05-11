export interface ReqTableColumnDef {
    readonly id: string;
    readonly labelKey: string;
    readonly minWidth: number;
    readonly sticky?: 'left' | 'right';
}

export const REQ_TABLE_COLUMNS: readonly ReqTableColumnDef[] = [
    { id: 'title', labelKey: 'requirement.form.title', minWidth: 180, sticky: 'left' },
    { id: 'description', labelKey: 'requirement.form.description', minWidth: 240 },
    { id: 'branch', labelKey: 'requirement.table.branch', minWidth: 160 },
    { id: 'prdStatus', labelKey: 'requirement.table.prdStatus', minWidth: 120 },
    { id: 'createdBy', labelKey: 'requirement.createdBy', minWidth: 100 },
    { id: 'sourceAndRisk', labelKey: 'requirement.table.sourceAndRisk', minWidth: 120 },
    { id: 'manager', labelKey: 'requirement.table.manager', minWidth: 120 },
    { id: 'priority', labelKey: 'requirement.form.priority', minWidth: 100 },
    { id: 'status', labelKey: 'requirement.form.status', minWidth: 120, sticky: 'right' },
    { id: 'productLine', labelKey: 'requirement.form.productLines', minWidth: 140 },
    { id: 'customer', labelKey: 'requirement.form.relatedCustomers', minWidth: 140 },
    { id: 'involvedFeatures', labelKey: 'requirement.form.involvedFeatures', minWidth: 140 },
    { id: 'expectedDeliveryDate', labelKey: 'requirement.form.expectedDeliveryDate', minWidth: 140 }
];

export type ReqTableColumnId = 'title' | 'description' | 'branch' | 'prdStatus' | 'createdBy' | 'sourceAndRisk' | 'manager' | 'priority' | 'status' | 'productLine' | 'customer' | 'involvedFeatures' | 'expectedDeliveryDate';

export const VISIBLE_COLUMNS_STORAGE_KEY = 'productRequirementsList_visibleColumns';
export const COLUMN_ORDER_STORAGE_KEY = 'productRequirementsList_columnOrder';
export const DEFAULT_COLUMN_ORDER: ReqTableColumnId[] = REQ_TABLE_COLUMNS.map(c => c.id as ReqTableColumnId);

export const getColumnConfig = (id: ReqTableColumnId): ReqTableColumnDef => REQ_TABLE_COLUMNS.find(c => c.id === id)!;

export type ReqGroupBy = 'none' | 'customer' | 'priority' | 'status' | 'manager' | 'productLine' | 'createdBy' | 'involvedFeatures';

export const COLUMN_GROUPBY_MAP: Partial<Record<ReqTableColumnId, ReqGroupBy>> = {
    manager: 'manager',
    priority: 'priority',
    status: 'status',
    productLine: 'productLine',
    customer: 'customer',
    createdBy: 'createdBy',
    involvedFeatures: 'involvedFeatures',
};

export const getSourceLocaleKey = (source: string) => {
    const normalized = String(source || '').trim();
    if (!normalized) return 'requirement.source.internal';
    if (normalized === 'Sales Project') return 'requirement.source.salesproject';
    if (normalized === 'Customer Request') return 'requirement.source.customerrequest';
    if (normalized === 'Ticket') return 'requirement.source.ticket';
    if (normalized === 'RDProject' || normalized.toUpperCase().startsWith('RDPROJECT-')) return 'requirement.source.rdproject';
    return `requirement.source.${normalized.toLowerCase().replace(/\s+/g, '')}`;
};
