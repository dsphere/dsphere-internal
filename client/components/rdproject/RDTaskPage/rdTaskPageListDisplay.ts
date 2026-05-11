import type { RDTask } from '../../../types';
import { normalizeRdTaskStatus } from '../../../utils/rdTaskStatus';

export type RdTaskTranslate = (key: string) => string;

export const LIST_META_FIELD_TRIGGER_CLASS =
    'outline-none rounded cursor-pointer select-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-1';

const REQUIREMENT_STATUS_KEY_MAP: Record<string, string> = {
    Pending: 'pending',
    In_Progress: 'inProgress',
    'In Progress': 'inProgress',
    Completed: 'completed',
    Cancelled: 'cancelled'
};

export function getCategoryBadgeClass(category?: string): string {
    const c = String(category || '').trim();
    if (c === 'Requirement') return 'bg-teal-50 text-teal-700 border-teal-200';
    if (c === 'Issue') return 'bg-red-50 text-red-600 border-red-100';
    if (c === 'Dev Task') return 'bg-blue-100 text-blue-700 border-blue-200';
    if (c === 'Test Task') return 'bg-green-100 text-green-700 border-green-200';
    if (c === 'Product Task') return 'bg-purple-100 text-purple-700 border-purple-200';
    return 'bg-indigo-50 text-indigo-600 border-indigo-100';
}

export function getCategoryLabel(category: string | undefined, t: RdTaskTranslate): string {
    const c = String(category || '').trim();
    if (c === 'Issue') return t('rdtask.drawer.category.issue');
    if (c === 'Dev Task') return t('rdtask.drawer.category.devTask');
    if (c === 'Test Task') return t('rdtask.drawer.category.testTask');
    if (c === 'Product Task') return t('rdtask.drawer.category.productTask');
    return t('rdtask.drawer.category.productDemand');
}

/** List row: collapse backend categories to Product Demand | Issue | Dev Task for inline select */
export function listCategorySelectValue(category?: string): 'Product Demand' | 'Issue' | 'Dev Task' {
    const c = String(category || '').trim();
    if (c === 'Product Demand') return 'Product Demand';
    if (c === 'Issue') return 'Issue';
    return 'Dev Task';
}

export function getListCategorySimpleLabel(category: string | undefined, t: RdTaskTranslate): string {
    const v = listCategorySelectValue(category);
    if (v === 'Product Demand') return t('rdtask.page.listCategory.requirement');
    if (v === 'Issue') return t('rdtask.page.listCategory.defect');
    return t('rdtask.page.listCategory.task');
}

export function getListCategorySimpleBadgeClass(category?: string): string {
    const v = listCategorySelectValue(category);
    if (v === 'Product Demand') return getCategoryBadgeClass('Product Demand');
    if (v === 'Issue') return getCategoryBadgeClass('Issue');
    return getCategoryBadgeClass('Dev Task');
}

export function getStatusLabel(status: string, isRequirement: boolean, t: RdTaskTranslate): string {
    if (isRequirement) {
        const key = REQUIREMENT_STATUS_KEY_MAP[status];
        if (key) return t(`rdproject.requirements.status.${key}`) || status;
        return status;
    }
    const normalized = normalizeRdTaskStatus(status);
    const statusKeyMap: Record<string, string> = {
        New: 'new',
        InProgress: 'inProgress',
        ReadyForTest: 'readyForTest',
        Testing: 'testing',
        TestFailed: 'testFailed',
        Closed: 'closed',
        Rejected: 'rejected',
        Suspended: 'suspended',
    };
    const key = statusKeyMap[normalized] || 'new';
    return t(`rdtask.drawer.status.${key}`) || status;
}

const STATUS_BADGE_MAP: Record<string, string> = {
    Closed: 'bg-green-100 text-green-800',
    InProgress: 'bg-purple-100 text-purple-800',
    ReadyForTest: 'bg-blue-100 text-blue-800',
    Testing: 'bg-blue-100 text-blue-800',
    TestFailed: 'bg-red-100 text-red-800',
    Rejected: 'bg-red-100 text-red-800',
    Suspended: 'bg-orange-100 text-orange-800',
    New: 'bg-yellow-100 text-yellow-800',
};

export function getStatusBadgeClass(status: string, isRequirement: boolean): string {
    if (isRequirement) {
        if (status === 'Completed') return 'bg-green-100 text-green-800';
        if (status === 'In_Progress' || status === 'In Progress') return 'bg-blue-100 text-blue-800';
        if (status === 'Cancelled') return 'bg-gray-100 text-gray-800';
        return 'bg-yellow-100 text-yellow-800';
    }
    const normalized = normalizeRdTaskStatus(status);
    return STATUS_BADGE_MAP[normalized] || 'bg-yellow-100 text-yellow-800';
}

export function getAutoIncrementTaskDisplayId(taskId: string): string {
    const numericId = Number.parseInt(String(taskId), 10);
    if (Number.isFinite(numericId)) return String(numericId + 999);
    return String(taskId);
}

export function sanitizeListTaskPatch(patch: Partial<RDTask>): Record<string, unknown> {
    const raw = patch as Record<string, unknown>;
    const sanitized: Record<string, unknown> = {};
    for (const k of Object.keys(patch)) {
        const v = raw[k];
        if (v === undefined) continue;
        if (k === 'assignedTo') {
            sanitized[k] = v === null || v === '' ? '' : String(v).trim();
        } else if (k === 'customerIds' && Array.isArray(v)) {
            sanitized[k] = [...new Set(v.map((x) => String(x).trim()).filter(Boolean))];
        } else {
            sanitized[k] = v;
        }
    }
    return sanitized;
}
