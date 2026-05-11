import { API_BASE_URL } from './base.js';

/** Raw `fetch` to API base — always sends session cookie (HttpOnly). Use instead of `fetch` outside `requestWithBase`. */
export const apiFetch = (input: string, init?: RequestInit) =>
  fetch(input, { credentials: 'include', ...init });

export const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export { API_BASE_URL };
