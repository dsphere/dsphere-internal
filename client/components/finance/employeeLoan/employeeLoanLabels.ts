/** i18n helpers for employee loan drawers (flat t(key) API). */
export function translateRecordStatus(t: (key: string) => string, status: string): string {
    if (!status) return '';
    const key = `employeeLoan.recordStatus.${status}`;
    const v = t(key);
    return v !== key ? v : status;
}

export function translateStepStatus(t: (key: string) => string, status: string): string {
    if (!status) return '';
    const key = `employeeLoan.stepStatus.${status}`;
    const v = t(key);
    return v !== key ? v : status;
}

export function fillTemplate(t: (key: string) => string, key: string, vars: Record<string, string>): string {
    let s = t(key);
    for (const [k, val] of Object.entries(vars)) {
        s = s.split(`{${k}}`).join(val);
    }
    return s;
}

/** Align with server `employeeLoan.service.js` approver checks (Accountant / Admin + 财务 / 管理员 aliases). */
function roleMatchesAccountant(name: string): boolean {
    const raw = String(name || '').trim();
    if (!raw) return false;
    const lower = raw.toLowerCase();
    if (lower === 'accountant' || lower === 'finance') return true;
    return raw === '财务';
}

function roleMatchesAdmin(name: string): boolean {
    const raw = String(name || '').trim();
    if (!raw) return false;
    const lower = raw.toLowerCase();
    if (lower === 'admin') return true;
    return raw === '管理员';
}

export type AdvanceApprovalStepLike = {
    stepOrder: number;
    status: string;
    approverId?: number | null;
    approverRole?: string | null;
};

/**
 * True when the current user may approve/reject the pending step (min step_order among Pending).
 * Same step shape is used for employee loan advances and payment-order (writeoff) approvals.
 */
export function canCurrentUserActOnPendingAdvanceStep(
    approvals: AdvanceApprovalStepLike[] | null | undefined,
    currentUserId: number | null | undefined,
    userRoleNames: string[]
): boolean {
    if (!approvals?.length || currentUserId == null || !Number.isFinite(Number(currentUserId))) return false;
    const pending = approvals
        .filter((a) => String(a.status || '').toLowerCase() === 'pending')
        .sort((a, b) => a.stepOrder - b.stepOrder);
    if (pending.length === 0) return false;
    const step = pending[0];
    if (step.approverId != null && step.approverId !== '') {
        return Number(step.approverId) === Number(currentUserId);
    }
    if (step.approverRole) {
        const role = String(step.approverRole).trim();
        const tLower = role.toLowerCase();
        if (tLower === 'accountant') {
            return userRoleNames.some((n) => roleMatchesAccountant(n));
        }
        if (tLower === 'admin') {
            return userRoleNames.some((n) => roleMatchesAdmin(n));
        }
        return userRoleNames.some((n) => String(n).trim().toLowerCase() === tLower);
    }
    return false;
}

/** Alias: writeoff approval rows use the same fields as advance approvals. */
export const canCurrentUserActOnPendingWriteoffStep = canCurrentUserActOnPendingAdvanceStep;
