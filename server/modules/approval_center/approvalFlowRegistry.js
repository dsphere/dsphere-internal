/**
 * Canonical names for BPM `flow_key`, `approval_instances.domain_type`,
 * approval-center `workflowType` (UI/API), and aggregated list row ids.
 *
 * Keep in sync with document-prd/modules/approval/architecture-approval-center-and-flows.md.
 */

/** Values stored in BPM `flow_key` and runtime `approval_instances.domain_type`. */
export const FLOW_KEYS = Object.freeze({
    LEAVE: 'leave',
    SICK_LEAVE: 'sick_leave',
    EXPENSE: 'expense',
    /** `workflowType` for this domain is still `payment` in UI/API (see WORKFLOW_TYPES). */
    LOAN_ADVANCE: 'loan_advance'
});

/**
 * `workflowType` on `/api/approval-center/:workflowType/:workflowId` and aggregated task list rows.
 * Differs from `domain_type` where the UI uses a short alias (`sick` vs `sick_leave`).
 */
export const WORKFLOW_TYPES = Object.freeze({
    EXPENSE: 'expense',
    LEAVE: 'leave',
    /** Employee loan advances (today: `employee_loan_advances`); future kernel domain_type will be FLOW_KEYS.LOAN_ADVANCE. */
    PAYMENT: 'payment',
    SICK: 'sick'
});

/**
 * Approval workflow modules extracted from expense surfaces so they can be wired
 * consistently in Approval Center flow definitions.
 */
export const EXPENSE_APPROVAL_WORKFLOW_MODULES = Object.freeze([
    {
        moduleKey: 'expense_claim',
        flowKey: FLOW_KEYS.EXPENSE,
        workflowType: WORKFLOW_TYPES.EXPENSE
    },
    {
        moduleKey: 'employee_loan_advance',
        flowKey: FLOW_KEYS.LOAN_ADVANCE,
        workflowType: WORKFLOW_TYPES.PAYMENT
    }
]);

export const APPROVAL_WORKFLOW_MODULES = Object.freeze([
    ...EXPENSE_APPROVAL_WORKFLOW_MODULES,
    {
        moduleKey: 'leave_request',
        flowKey: FLOW_KEYS.LEAVE,
        workflowType: WORKFLOW_TYPES.LEAVE
    },
    {
        moduleKey: 'sick_leave_request',
        flowKey: FLOW_KEYS.SICK_LEAVE,
        workflowType: WORKFLOW_TYPES.SICK
    }
]);

/** Prefixes for legacy aggregated list `id` fields: `${prefix}-${numericBusinessId}`. Kernel inbox rows use task UUID as `id` instead. */
export const AGGREGATED_LIST_ID_PREFIX = Object.freeze({
    EXPENSE: 'expense',
    LEAVE: 'leave',
    PAYMENT: 'payment'
});

/**
 * Emit API `workflowType` from kernel `approval_instances.domain_type`.
 * @param {string} domainType
 * @returns {string}
 */
export function domainTypeToWorkflowType(domainType) {
    const d = String(domainType || '').trim() || 'workflow';
    if (d === FLOW_KEYS.SICK_LEAVE) return WORKFLOW_TYPES.SICK;
    if (d === FLOW_KEYS.LOAN_ADVANCE) return WORKFLOW_TYPES.PAYMENT;
    return d;
}

/**
 * Normalize path/query `workflowType` before branching in detail handlers.
 * Accepts `sick_leave` as an alias for `sick` for forward compatibility.
 * @param {string} [workflowType]
 * @returns {string}
 */
export function normalizeInboundWorkflowType(workflowType) {
    const w = String(workflowType || '').trim();
    if (w === FLOW_KEYS.SICK_LEAVE) return WORKFLOW_TYPES.SICK;
    return w;
}

/**
 * Inverse for tests and future redirects (optional).
 * @param {string} workflowType
 * @returns {string}
 */
export function workflowTypeToDomainType(workflowType) {
    const w = String(workflowType || '').trim();
    if (w === WORKFLOW_TYPES.SICK) return FLOW_KEYS.SICK_LEAVE;
    if (w === WORKFLOW_TYPES.PAYMENT) return FLOW_KEYS.LOAN_ADVANCE;
    return w;
}

/**
 * @param {string} prefix — e.g. `expense`, `leave`, `payment`
 * @param {number|string} businessId — numeric id for expense/payment; **leave** uses UUID string
 * @returns {string} e.g. `expense-42`, `leave-<uuid>`
 */
export function buildAggregatedListRowId(prefix, businessId) {
    const p = String(prefix || '').trim();
    if (!p) {
        const err = new Error('prefix required');
        err.statusCode = 400;
        throw err;
    }
    if (businessId === null || businessId === undefined || businessId === '') {
        const err = new Error('businessId required');
        err.statusCode = 400;
        throw err;
    }
    if (typeof businessId === 'number' || (typeof businessId === 'string' && /^\d+$/.test(businessId.trim()))) {
        const n = Number(businessId);
        if (!Number.isFinite(n)) {
            const err = new Error('invalid numeric businessId');
            err.statusCode = 400;
            throw err;
        }
        return `${p}-${n}`;
    }
    const s = String(businessId).trim();
    if (!s) {
        const err = new Error('businessId required');
        err.statusCode = 400;
        throw err;
    }
    return `${p}-${s}`;
}

/**
 * @param {string} rowId — e.g. `expense-12`, `leave-<uuid>`
 * @returns {{ prefix: string, businessId: string } | null} — only **known** `AGGREGATED_LIST_ID_PREFIX` values
 */
export function parseAggregatedListRowId(rowId) {
    const s = String(rowId || '');
    const prefixes = Object.values(AGGREGATED_LIST_ID_PREFIX);
    for (const prefix of prefixes) {
        const head = `${prefix}-`;
        if (s.startsWith(head) && s.length > head.length) {
            return { prefix, businessId: s.slice(head.length) };
        }
    }
    return null;
}
