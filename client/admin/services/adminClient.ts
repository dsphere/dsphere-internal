const API_BASE = String(import.meta.env.VITE_OPERATION_PLATFORM_API_BASE || '/api').replace(
  /\/$/,
  ''
);

export class AdminClientError extends Error {
  status: number;
  /** App error code from JSON when present (e.g. MENU_POLICY_RESTRICTED_OMITTED) */
  code: string | null;
  /** Raw parsed JSON error body, or null */
  payload: any;
  method: string;
  path: string;

  constructor(
    message: string,
    status: number,
    code: string | null = null,
    payload: any = null,
    method = 'GET',
    path = ''
  ) {
    super(message);
    this.name = 'AdminClientError';
    this.status = status;
    this.code = code;
    this.payload = payload;
    this.method = method;
    this.path = path;
  }
}

export type AdminRequestInit = RequestInit & {
  suppressErrorStatuses?: number[];
};

function buildUrl(path: string): string {
  if (path.startsWith('http://') || path.startsWith('https://')) return path;
  return `${API_BASE}${path.startsWith('/') ? path : `/${path}`}`;
}

function buildAdminErrorMessage(json: any, status: number): string {
  if (json?.parseError) {
    return `Request failed (HTTP ${status}) — response was not JSON. Preview: ${String(json?.rawPreview || '')}`;
  }
  const base = json?.error || json?.message || `Request failed (HTTP ${status})`;
  const appCode = json?.code != null ? String(json.code) : null;
  const withCode = appCode && !String(base).includes(appCode) ? `${base} [${appCode}]` : base;
  let out = json?.hint ? `${withCode} — ${json.hint}` : withCode;
  if (json?.requestBody != null && typeof json.requestBody === 'object') {
    out += ` — ${JSON.stringify(json.requestBody)}`;
  }
  return out;
}

export async function request<T>(path: string, init?: AdminRequestInit): Promise<T> {
  const isFormDataBody = typeof FormData !== 'undefined' && init?.body instanceof FormData;
  const headers = {
    ...(isFormDataBody ? {} : { 'Content-Type': 'application/json' }),
    ...(init?.headers || {})
  };
  const method = (init?.method || 'GET').toUpperCase();
  const fullUrl = buildUrl(path);
  // Destructure headers out of init so that spreading restInit does NOT overwrite the
  // carefully-merged headers above (JS object spread: last key wins, so `...init` would
  // silently replace `headers` with only init.headers, dropping Content-Type).
  const { headers: _initHeaders, suppressErrorStatuses = [], ...restInit } = init || {};
  const response = await fetch(fullUrl, {
    credentials: 'include',
    headers,
    ...restInit
  });

  const raw = await response.text();
  let json: any = null;
  if (raw) {
    try {
      json = JSON.parse(raw);
    } catch {
      json = { parseError: true, rawPreview: raw.length > 800 ? `${raw.slice(0, 800)}…` : raw };
    }
  }

  if (!response.ok) {
    const message = buildAdminErrorMessage(json, response.status);
    const appCode = json?.code != null ? String(json.code) : null;
    const actionCodeHeader = Boolean(
      (init?.headers as Record<string, string> | undefined)?.['X-OP-Action-Code'] ||
        (init?.headers as Record<string, string> | undefined)?.['x-op-action-code']
    );
    const suppressStatusSet = new Set(suppressErrorStatuses);
    const shouldLogFailure = !suppressStatusSet.has(response.status);
    if (shouldLogFailure) {
       
      console.error('[operation-platform] API request failed', {
        method,
        path,
        url: fullUrl,
        status: response.status,
        actionCodeHeader: actionCodeHeader ? 'present' : 'absent',
        responseBody: json,
        requestBody: isFormDataBody ? '(form-data)' : typeof init?.body === 'string' ? init?.body : undefined
      });
    }
    throw new AdminClientError(message, response.status, appCode, json, method, path);
  }

  return json as T;
}
