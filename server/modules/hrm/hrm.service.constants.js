export const EMPLOYMENT_STATUSES = new Set(['ACTIVE', 'PROBATION', 'SUSPENDED', 'RESIGNED', 'TERMINATED']);
export const ORG_STATUSES = new Set(['ACTIVE', 'INACTIVE']);
export const LEAVE_REQUEST_STATUSES = new Set(['PENDING', 'PENDING_MANAGER', 'PENDING_HR', 'APPROVED', 'REJECTED', 'CANCELLED']);
export const ATTENDANCE_STATUSES = new Set(['PRESENT', 'ABSENT', 'WFH', 'LATE', 'ON_LEAVE', 'HOLIDAY']);
export const CHECKLIST_CATEGORIES = new Set(['ONBOARDING', 'OFFBOARDING']);
export const CHECKLIST_TASK_STATUSES = new Set(['TODO', 'IN_PROGRESS', 'DONE', 'BLOCKED']);
export const PERFORMANCE_CYCLE_STATUSES = new Set(['OPEN', 'CLOSED']);
export const COMPENSATION_STATUSES = new Set(['SUBMITTED', 'APPROVED', 'REJECTED', 'APPLIED']);
export const LEAVE_POLICY_STATUSES = new Set(['ACTIVE', 'INACTIVE']);
export const LEAVE_POLICY_GENDERS = new Set(['ALL', 'MALE', 'FEMALE']);
export const LEAVE_POLICY_CALCULATION_TYPES = new Set(['FIXED', 'DYNAMIC']);
export const EDUCATION_LEVELS = new Set(['ASSOCIATE', 'BACHELOR', 'MASTER', 'DOCTORATE']);
export const EMERGENCY_RELATIONSHIPS = new Set(['FATHER', 'MOTHER', 'SPOUSE', 'FRIEND']);

export const normalizeStatus = (value, allowed, fallback) => {
    const normalized = String(value || fallback).trim().toUpperCase();
    if (!allowed.has(normalized)) {
        const error = new Error(`Invalid status: ${value}`);
        error.statusCode = 400;
        throw error;
    }
    return normalized;
};
