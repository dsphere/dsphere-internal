/**
 * Unified RD task status definitions and legacy → new normalization.
 *
 * New statuses (8):
 *   New | InProgress | ReadyForTest | Testing | TestFailed | Closed | Rejected | Suspended
 *
 * "New" display text = 新建/New.
 * "Closed" display text = 已完成/Completed.
 * Terminal states: Closed (已完成), Rejected (已拒绝).
 *
 * This module is the single source of truth for RD task status taxonomy.
 */

export type RdTaskStatus =
    | 'New'
    | 'InProgress'
    | 'ReadyForTest'
    | 'Testing'
    | 'TestFailed'
    | 'Closed'
    | 'Rejected'
    | 'Suspended';

export const ALL_RD_TASK_STATUSES: readonly { val: RdTaskStatus; key: string }[] = [
    { val: 'New', key: 'new' },
    { val: 'InProgress', key: 'inProgress' },
    { val: 'ReadyForTest', key: 'readyForTest' },
    { val: 'Testing', key: 'testing' },
    { val: 'TestFailed', key: 'testFailed' },
    { val: 'Closed', key: 'closed' },
    { val: 'Rejected', key: 'rejected' },
    { val: 'Suspended', key: 'suspended' },
];

export const RD_TASK_TERMINAL_STATUSES: ReadonlySet<string> = new Set<string>([
    'Closed', 'Rejected',
]);

export const RD_TASK_BLOCKED_STATUSES: readonly string[] = ['Suspended'];

export const RD_TASK_QUICK_STATUS_OPTIONS: readonly RdTaskStatus[] = [
    'InProgress', 'ReadyForTest', 'Testing', 'Closed', 'Rejected',
];

const LEGACY_MAP: Record<string, RdTaskStatus> = {
    'New': 'New',
    'Under PRD': 'InProgress',
    'Under_PRD': 'InProgress',
    'Done PRD': 'InProgress',
    'Done_PRD': 'InProgress',
    'Developing': 'InProgress',
    'Developed': 'ReadyForTest',
    'Ready for Testing': 'ReadyForTest',
    'Ready_for_Testing': 'ReadyForTest',
    'Testing': 'Testing',
    'Tested': 'Closed',
    'Test Failed': 'TestFailed',
    'Test_Failed': 'TestFailed',
    'TestFailed': 'TestFailed',
    'On Hold': 'Suspended',
    'On_Hold': 'Suspended',
    'Rejected': 'Rejected',
    'Online': 'Closed',
    'Deployed': 'Closed',
    'Closed': 'Closed',
    'InProgress': 'InProgress',
    'ReadyForTest': 'ReadyForTest',
    'Suspended': 'Suspended',
    'Completed': 'Closed',
    'Pending': 'New',
};

/**
 * Normalize any legacy or new status string to the canonical new status.
 * Unknown values fall back to 'New'.
 */
export function normalizeRdTaskStatus(status: string | null | undefined): RdTaskStatus {
    if (!status) return 'New';
    const trimmed = status.trim();
    return LEGACY_MAP[trimmed] ?? 'New';
}

/** Whether a (possibly legacy) status represents a terminal/finished state. */
export function isRdTaskTerminal(status: string | null | undefined): boolean {
    return RD_TASK_TERMINAL_STATUSES.has(normalizeRdTaskStatus(status));
}
