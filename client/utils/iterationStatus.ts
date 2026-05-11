/**
 * Normalize iteration status from API/DB (including legacy values) to the current enum.
 * Use this before passing to StatusBadge or for i18n keys.
 */
export type IterationStatus = 'NotStarted' | 'InProgress' | 'Paused' | 'PendingRelease' | 'Deploying' | 'Published' | 'Released' | 'Completed' | 'Closed';

const VALID: IterationStatus[] = ['NotStarted', 'InProgress', 'Paused', 'PendingRelease', 'Deploying', 'Published', 'Released', 'Completed', 'Closed'];

export function normalizeIterationStatus(status: string | undefined): IterationStatus {
    if (!status) return 'NotStarted';
    if (status === 'Pending') return 'NotStarted';
    if (status === 'In Progress') return 'InProgress';
    if (status === 'Cancelled') return 'Closed';
    if (status === 'Completed') return 'Published';
    if (VALID.includes(status as IterationStatus)) return status as IterationStatus;
    return 'NotStarted';
}

/**
 * Iterations that belong in the "completed / historical" bucket (not in "incomplete" in pickers).
 * Aligns with ProductIterationsTab: incomplete excludes Published, Released, Closed.
 */
export function isIterationTerminalForTaskDropdown(status: string | undefined): boolean {
    const n = normalizeIterationStatus(status);
    return n === 'Published' || n === 'Released' || n === 'Closed';
}

export type IterationAction = 'start' | 'pause' | 'resume' | 'close' | 'publish' | 'deploy' | 'reopen';

interface ActionDef {
    action: IterationAction;
    targetStatus?: IterationStatus;
    i18nKey: string;
    variant: 'primary' | 'warning' | 'danger' | 'success';
}

const STATE_MACHINE: Record<IterationStatus, ActionDef[]> = {
    NotStarted: [
        { action: 'start', targetStatus: 'InProgress', i18nKey: 'iteration.action.start', variant: 'primary' },
    ],
    InProgress: [
        { action: 'pause', targetStatus: 'Paused', i18nKey: 'iteration.action.pause', variant: 'warning' },
        { action: 'publish', i18nKey: 'iteration.action.publish', variant: 'success' },
    ],
    Paused: [
        { action: 'resume', targetStatus: 'InProgress', i18nKey: 'iteration.action.resume', variant: 'primary' },
        { action: 'close', targetStatus: 'Closed', i18nKey: 'iteration.action.close', variant: 'danger' },
    ],
    PendingRelease: [
        { action: 'deploy', i18nKey: 'iteration.action.deploy', variant: 'success' },
    ],
    Deploying: [],
    Published: [],
    Released: [],
    Completed: [],
    Closed: [
        { action: 'reopen', targetStatus: 'InProgress', i18nKey: 'iteration.action.reopen', variant: 'primary' },
    ],
};

/**
 * Returns available actions for a given iteration status.
 * Each action includes its target status, i18n key, and button style variant.
 */
export function getAvailableActions(status: string | undefined): ActionDef[] {
    return STATE_MACHINE[normalizeIterationStatus(status)] || [];
}
