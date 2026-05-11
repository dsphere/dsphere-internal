export const QA_INVENTORY_STATUS_OPTIONS = [
    'Draft',
    'Ready',
    'In Testing',
    'Passed',
    'Failed',
    'Blocked',
    'Archived'
];

export const QA_INVENTORY_STATUS_TRANSITIONS = {
    Draft: ['Ready', 'Blocked'],
    Ready: ['In Testing', 'Blocked'],
    'In Testing': ['Passed', 'Failed', 'Blocked'],
    Failed: ['In Testing', 'Blocked'],
    Blocked: ['In Testing', 'Failed'],
    Passed: ['Archived'],
    Archived: []
};

export const QA_INVENTORY_SCHEDULE_REQUIRED_STATUSES = [
    'Ready',
    'In Testing',
    'Passed',
    'Failed',
    'Blocked',
    'Archived'
];

export const QA_INVENTORY_LINKED_CASE_REQUIRED_STATUSES = [
    'In Testing',
    'Passed',
    'Failed',
    'Blocked',
    'Archived'
];

export const QA_INVENTORY_EXECUTED_CASE_REQUIRED_STATUSES = [
    'Passed',
    'Failed',
    'Archived'
];

export const QA_INVENTORY_VALIDATION_ERRORS = {
    invalidTransition: 'Invalid status transition. Please follow the QA lifecycle flow.',
    invalidDateRange: 'End date cannot be earlier than start date.',
    requireOwner: 'Owner is required before moving beyond Draft.',
    requireSchedule: 'Start date, end date, and iteration are required for this status.',
    requireLinkedCases: 'At least one linked test case is required for this status.',
    requireExecutedCases: 'At least one executed test case is required before final statuses.'
};

export const normalizeInventoryStatus = (value) => {
    const status = String(value || '').trim();
    return status || 'Draft';
};

export const isInventoryTransitionAllowed = (fromStatus, toStatus) => {
    const from = normalizeInventoryStatus(fromStatus);
    const to = normalizeInventoryStatus(toStatus);
    if (from === to) return true;
    return (QA_INVENTORY_STATUS_TRANSITIONS[from] || []).includes(to);
};

export const toInventoryCaseResult = (value) => {
    const rawValue = (
        value
        && typeof value === 'object'
        && !Array.isArray(value)
        && Object.prototype.hasOwnProperty.call(value, 'result')
    )
        ? value.result
        : value;
    const normalized = String(rawValue || '').toLowerCase();
    if (normalized.includes('pass')) return 'pass';
    if (normalized.includes('fail')) return 'failed';
    if (normalized.includes('block')) return 'block';
    return 'ignore';
};

export const countExecutedLinkedCases = (linkedTestCaseIds = [], inventoryTestCaseResults = {}) => (
    linkedTestCaseIds.reduce((count, testCaseId) => (
        toInventoryCaseResult(inventoryTestCaseResults[String(testCaseId)]) === 'ignore'
            ? count
            : count + 1
    ), 0)
);

