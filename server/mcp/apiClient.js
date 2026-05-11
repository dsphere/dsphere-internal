import { getConfig } from './config.js';

function buildHeaders() {
  const { auth } = getConfig();
  return {
    'Content-Type': 'application/json',
    'x-user-id': auth.userId,
    'x-user-name': auth.userName,
    'x-user-role': auth.userRole,
    'x-request-source': 'mcp',
  };
}

async function request(method, path, body) {
  const { baseUrl } = getConfig();
  const url = `${baseUrl}${path}`;
  const options = {
    method,
    headers: buildHeaders(),
  };
  if (body !== undefined) {
    options.body = JSON.stringify(body);
  }

  const start = Date.now();
  let res;
  try {
    res = await fetch(url, options);
  } catch (err) {
    const elapsed = Date.now() - start;
    logCall(method, path, 'error', elapsed);
    throw new Error(`Network error calling ${method} ${path}: ${err.message}`);
  }

  const elapsed = Date.now() - start;

  if (!res.ok) {
    let errorBody;
    try { errorBody = await res.json(); } catch { errorBody = null; }
    const message = errorBody?.error || errorBody?.message || `HTTP ${res.status}`;
    logCall(method, path, `err:${res.status}`, elapsed);
    throw new Error(message);
  }

  const data = await res.json();
  logCall(method, path, 'ok', elapsed);
  return data;
}

function logCall(method, path, status, elapsedMs) {
  const ts = new Date().toISOString();
  process.stderr.write(`[${ts}] API ${method} ${path} STATUS=${status} ELAPSED=${elapsedMs}ms\n`);
}

export const apiClient = {
  get:   (path) => request('GET', path),
  post:  (path, body) => request('POST', path, body),
  patch: (path, body) => request('PATCH', path, body),
  put:   (path, body) => request('PUT', path, body),
  del:   (path) => request('DELETE', path),
};
