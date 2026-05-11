/**
 * Report module/function usage for statistics. Fire-and-forget; does not block UI.
 * Align with backend POST /api/usage/events and usageConstants (see document-prd/modules/module-function-usage/api.md).
 */
import { api } from '../services/api';
import { isAllowed } from '../constants/usageConstants';
import type { User } from '../types';

/** True when a user is logged in. Usage is recorded for all users; viewing usage stats uses AUDIT API keys (see /api/usage mount). */
function canReportUsage(): boolean {
  if (typeof window === 'undefined') return false;
  const raw = localStorage.getItem('dsphere_user') || localStorage.getItem('dsphere_runner_user');
  if (!raw) return false;
  try {
    const user = JSON.parse(raw) as User;
    return Boolean(user?.id);
  } catch {
    return false;
  }
}

/**
 * Report a single usage event. Only allowed (module, function) pairs are sent.
 * Safe to call from any component; failures are logged but not thrown.
 */
export function reportUsage(module: string, fn: string, sessionId?: string): void {
  if (!module || !fn) return;
  if (!isAllowed(module, fn)) return;
  if (!canReportUsage()) return;
  if (import.meta.env?.DEV) console.log('[reportUsage]', module, fn);
  api
    .postUsageEvents({ module, function: fn, session_id: sessionId })
    .catch((err) => {
      if (import.meta.env?.DEV) console.warn('[reportUsage] failed', module, fn, err);
    });
}
