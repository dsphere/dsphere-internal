import { getAuthHeaders } from '../../utils/auth';
import { resolveHttpErrorMessage } from '../../utils/apiErrorLocale';

export const API_BASE_URL = (() => {
  const envBase = String(import.meta.env?.VITE_API_BASE_URL || '').trim();
  if (envBase) {
    return envBase.replace(/\/$/, '');
  }
  if (window.location.protocol === 'file:') {
    const port = String(import.meta.env?.VITE_API_PORT || '8443').trim() || '8443';
    return `http://localhost:${port}/api`;
  }
  return '/api';
})();

/** SPA path for access-denial audit (`x-page-uri`). Same-origin only; best-effort. */
function buildClientPageUriHeader(): string | undefined {
  if (typeof window === 'undefined') return undefined;
  try {
    const { pathname, search, hash } = window.location;
    const raw = `${pathname || ''}${search || ''}${hash || ''}`;
    if (!raw) return undefined;
    const max = 2048;
    const clipped = raw.length > max ? raw.slice(0, max) : raw;
    return encodeURIComponent(clipped);
  } catch {
    return undefined;
  }
}

export class ApiServiceBase {
  protected useMock = false;

  protected getHeaders() {
    return getAuthHeaders();
  }

  public async requestWithBase(baseUrl: string, endpoint: string, options: RequestInit = {}) {
    const isFormData =
      typeof FormData !== 'undefined' &&
      options.body != null &&
      (options.body instanceof FormData ||
        Object.prototype.toString.call(options.body) === '[object FormData]');

    const mergedHeaders: Record<string, string> = {
      ...this.getHeaders(),
      ...(options.headers as Record<string, string> | undefined),
    };
    const pageUriHdr = buildClientPageUriHeader();
    if (pageUriHdr && mergedHeaders['x-page-uri'] === undefined && mergedHeaders['X-Page-Uri'] === undefined) {
      mergedHeaders['x-page-uri'] = pageUriHdr;
    }
    if (isFormData) {
      delete mergedHeaders['Content-Type'];
      delete mergedHeaders['content-type'];
    }

    const response = await fetch(`${baseUrl}${endpoint}`, {
      ...options,
      credentials: 'include',
      headers: mergedHeaders,
    });

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      const errNested = errorData?.error;
      const nestedMessage =
        errNested && typeof errNested === 'object' && typeof (errNested as { message?: string }).message === 'string'
          ? String((errNested as { message: string }).message).trim()
          : '';
      const message =
        response.status === 403 ||
        typeof errorData?.error === 'string' ||
        typeof errorData?.errorCode === 'string'
          ? resolveHttpErrorMessage(errorData, response.status)
          : nestedMessage || `API Error: ${response.statusText}`;
      const error: any = new Error(message);
      error.status = response.status;
      error.data = errorData;
      error.response = { status: response.status, data: errorData };
      throw error;
    }

    const text = await response.text();
    return text ? JSON.parse(text) : null;
  }

  public async request(endpoint: string, options: RequestInit = {}) {
    return this.requestWithBase(API_BASE_URL, endpoint, options);
  }

  protected delay(ms: number) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}
