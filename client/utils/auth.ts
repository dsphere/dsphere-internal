
/**
 * Desktop runner / file:// still use localStorage-backed headers (no shared cookie with API host).
 * Normal browser app: identity is HttpOnly session cookie only — do not send forgeable x-user-* headers.
 */
const useClientIdentityHeaders = (): boolean => {
  if (typeof window === 'undefined') return false;
  if (window.location.protocol === 'file:') return true;
  return Boolean((window as unknown as { rdtaskJobs?: unknown }).rdtaskJobs
    || (window as unknown as { desktopRunner?: unknown }).desktopRunner);
};

/**
 * Helper for API calls: Content-Type + optional client identity (non-browser shells only).
 * Browser: rely on `credentials: 'include'` + session cookie.
 */
export const getAuthHeaders = (): Record<string, string> => {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json'
  };

  if (!useClientIdentityHeaders()) {
    return headers;
  }

  const isDesktopRunnerShell = typeof window !== 'undefined'
    && Boolean((window as unknown as { rdtaskJobs?: unknown }).rdtaskJobs
      || (window as unknown as { desktopRunner?: unknown }).desktopRunner);
  const primaryKey = isDesktopRunnerShell ? 'dsphere_runner_user' : 'dsphere_user';
  const fallbackKey = isDesktopRunnerShell ? 'dsphere_user' : null;
  const userStr = localStorage.getItem(primaryKey) || (fallbackKey ? localStorage.getItem(fallbackKey) : null);

  if (userStr) {
    try {
      const user = JSON.parse(userStr);
      if (user.id !== undefined && user.id !== null) headers['x-user-id'] = String(user.id);
      if (user.name) headers['x-user-name'] = encodeURIComponent(user.name);
      if (user.email) headers['x-user-email'] = encodeURIComponent(user.email);
      const roles = [
        ...(Array.isArray(user.roles) ? user.roles : []),
        ...(user.role ? [user.role] : [])
      ]
        .map((role: unknown) => String(role || '').trim())
        .filter(Boolean);
      const lowerRoles = roles.map((role: string) => role.toLowerCase());
      const elevated = roles.find((role: string) => (
        ['admin', 'accountant', 'manager', 'hr', 'hr_admin', 'hr manager', 'hr_manager'].includes(role.toLowerCase())
      ));
      const effectiveRole = elevated || roles[0] || null;
      if (effectiveRole) headers['x-user-role'] = encodeURIComponent(effectiveRole);
      if (lowerRoles.length > 0) {
        headers['x-user-roles'] = encodeURIComponent(JSON.stringify(lowerRoles));
      }
      if (user.pageAccess) headers['x-user-page-access'] = JSON.stringify(user.pageAccess);
    } catch (e) {
      console.error('Failed to parse user info', e);
    }
  }
  return headers;
};
