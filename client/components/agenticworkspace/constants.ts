export const EXECUTION_STATUS_BADGE: Record<string, string> = {
    pending: 'bg-gray-100 text-gray-600',
    queued: 'bg-blue-100 text-blue-700',
    running: 'bg-green-100 text-green-700',
    completed: 'bg-emerald-100 text-emerald-700',
    failed: 'bg-red-100 text-red-700',
    cancelled: 'bg-gray-100 text-gray-500',
};

export function capitalizeStatus(status: string | null | undefined): string {
    const s = String(status || '').trim();
    if (!s) return '—';
    return s.charAt(0).toUpperCase() + s.slice(1);
}

export const TASK_TYPE_BADGE: Record<string, string> = {
    general: 'bg-purple-100 text-purple-700',
    rdtask: 'bg-blue-100 text-blue-700',
};

export const TERMINAL_STATUSES = new Set(['completed', 'failed', 'cancelled']);

export function getWorkspaceStatusBadgeClass(status: string | null | undefined): string {
    const normalized = String(status || '').toLowerCase();
    if (normalized === 'active') return 'bg-green-100 text-green-700';
    if (normalized === 'archived') return 'bg-gray-100 text-gray-600';
    return 'bg-blue-100 text-blue-700';
}

export function getRunnerStatusBadgeClass(status: string | null | undefined): string {
    const normalized = String(status || '').toLowerCase();
    if (normalized === 'online') return 'bg-green-100 text-green-700';
    if (normalized === 'offline') return 'bg-gray-100 text-gray-600';
    if (normalized === 'busy') return 'bg-amber-100 text-amber-700';
    return 'bg-blue-100 text-blue-700';
}

export function normalizeLogoUrl(raw: string | null | undefined): string {
    const v = String(raw || '').trim();
    if (!v) return '';
    if (!v.startsWith('/')) return v;
    if (typeof window === 'undefined') return v;
    return `${window.location.origin}${v}`;
}
