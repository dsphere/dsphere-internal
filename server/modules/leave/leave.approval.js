/**
 * Approval helper functions — role checks and BPM-backed flow resolution.
 */
import { resolveApprovalStepsFromStore } from '../approval_center/approvalFlowDefinition.service.js';
import { getUserRoleNames as getUserAssignedRoleNames } from '../../utils/userRoles.js';

export { getSupervisorChain } from './leave.supervisorChain.js';

/**
 * Get all role names for a user from the database
 */
export async function getUserRoleNames(userId) {
    return getUserAssignedRoleNames(userId);
}

/**
 * Check if user has the required approver role
 */
export function userHasApproverRole(userRoleNames, approverRole) {
    if (!approverRole) return false;
    const target = String(approverRole).trim();
    if (!target) return false;
    if (userRoleNames.includes(target)) return true;
    const tLower = target.toLowerCase();
    if (userRoleNames.some((n) => String(n || '').trim().toLowerCase() === tLower)) return true;
    return false;
}

/**
 * Check if the current user can authorize this pending step
 */
export function canAuthorizePendingStep(step, userId, userRoleNames) {
    if (step.approver_id && Number(step.approver_id) === Number(userId)) {
        return true;
    }
    if (step.approver_role) {
        return userHasApproverRole(userRoleNames, step.approver_role);
    }
    return false;
}

/**
 * Build approval steps for leave from the active BPM definition (`flowKey = leave`).
 */
export async function buildDefaultApprovalSteps(userId, tenantId) {
    return resolveApprovalStepsFromStore('leave', Number(userId), tenantId);
}
