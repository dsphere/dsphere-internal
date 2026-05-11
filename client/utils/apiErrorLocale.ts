/**
 * API / fetch error text for the UI.
 * - **401** — if the JSON body includes `error` (e.g. wrong password on `/api/auth/login`), that string is shown;
 *   otherwise `error.auth.required` (未登录 / 会话失效).
 * - **403** and permission-related codes → unified `error.permission.denied` (e.g. 权限不足).
 * - Use `showApiError` from `NotificationContext` / `useDialog` in catch blocks instead of ad-hoc messages.
 */
import { translations, Language } from './translations';

/**
 * Keys into `translations[en|zh]`. Some locale modules export `as LocaleMap` (`Record<string, string>`),
 * so TypeScript omits those dotted keys from `keyof typeof translations.en` even though they are merged at runtime.
 */
type TranslationLookupKey = keyof typeof translations.en;

/** Assert a known-good runtime key for indexing `translations`. */
const trKey = (id: string) => id as TranslationLookupKey;

let apiErrorLanguage: Language = 'en';

/** Keep API error message resolution aligned with LanguageProvider. */
export function syncApiErrorLanguage(lang: Language): void {
  apiErrorLanguage = lang;
}

/** Same copy as `error.permission.denied` (e.g. 权限不足 / Insufficient permissions). */
export function getPermissionDeniedMessage(): string {
  return translatePermissionDenied();
}

const ERROR_CODE_TO_KEY: Record<string, TranslationLookupKey> = {
  INSUFFICIENT_PAGE_ACCESS: trKey('error.permission.denied'),
  MISSING_PAGE_ACCESS: trKey('error.permission.denied'),
  HR_SICK_LEAVE_NO_PENDING_TASK: trKey('hr.error.sickLeaveNoPendingTask'),
  WORKSPACE_NOT_READY: trKey('error.dsphere.workspaceNotReady'),
};

function translatePermissionDenied(): string {
  const key = trKey('error.permission.denied');
  const msg = translations[apiErrorLanguage][key];
  return typeof msg === 'string' && msg.length > 0 ? msg : 'Insufficient permissions';
}

/** Use HTTP status so 403 never surfaces as a resource-specific “Failed to load …” string. */
export function resolveHttpErrorMessage(
  errorData: { error?: string; errorCode?: string; detail?: string; hint?: string },
  status: number
): string {
  if (status === 403) {
    return translatePermissionDenied();
  }
  if (status === 401) {
    // Login and other routes may return 401 with a specific body, e.g. { error: 'Incorrect password' }.
    // Do not replace that with the generic "session required" copy.
    const errStr = typeof errorData?.error === 'string' ? errorData.error.trim() : '';
    if (errStr.length > 0) {
      return resolveApiErrorMessage(errorData);
    }
    const key = trKey('error.auth.required');
    const msg = translations[apiErrorLanguage][key];
    if (typeof msg === 'string' && msg.length > 0) {
      return msg;
    }
  }
  return resolveApiErrorMessage(errorData);
}

export function resolveApiErrorMessage(errorData: {
  error?: string;
  errorCode?: string;
  /** Backend may attach diagnostics (e.g. Alipay gateway message). */
  detail?: string;
  hint?: string;
}): string {
  const code = errorData.errorCode;
  if (code && ERROR_CODE_TO_KEY[code]) {
    const key = ERROR_CODE_TO_KEY[code];
    const msg = translations[apiErrorLanguage][key];
    if (typeof msg === 'string' && msg.length > 0) {
      return msg;
    }
  }
  const errStr = typeof errorData.error === 'string' ? errorData.error.trim() : '';
  if (errStr === 'workspace_not_ready') {
    const key = trKey('error.dsphere.workspaceNotReady');
    const msg = translations[apiErrorLanguage][key];
    if (typeof msg === 'string' && msg.length > 0) {
      return msg;
    }
  }
  let base = errorData.error || 'Unknown error';
  const detail = typeof errorData.detail === 'string' ? errorData.detail.trim() : '';
  if (detail) {
    base = `${base}: ${detail}`;
  }
  const hint = typeof errorData.hint === 'string' ? errorData.hint.trim() : '';
  if (hint) {
    base = `${base}\n${hint}`;
  }
  return base;
}

export function isPermissionDeniedError(error: unknown): boolean {
  const e = error as { status?: number; response?: { status?: number; data?: { errorCode?: string } }; data?: { errorCode?: string }; message?: string };
  const status = e?.status ?? e?.response?.status;
  if (status === 403) return true;
  const msg = String(e?.message || '').toLowerCase();
  if (msg.includes('forbidden')) return true;
  if (msg.includes('missing page access')) return true;
  if (msg.includes('insufficient page access')) return true;
  const code = e?.data?.errorCode ?? e?.response?.data?.errorCode;
  if (code === 'INSUFFICIENT_PAGE_ACCESS' || code === 'MISSING_PAGE_ACCESS') return true;
  return false;
}

/** Prefer for catch blocks: permission first, then API message, then localized resource fallback. */
export function resolveLoadFailureMessage(error: unknown, resourceFallback: string): string {
  if (isPermissionDeniedError(error)) {
    return translatePermissionDenied();
  }
  const msg = String((error as { message?: string })?.message || '').trim();
  if (msg.length > 0) return msg;
  return resourceFallback;
}
