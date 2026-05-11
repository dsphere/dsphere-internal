import { type Page } from '@playwright/test'

export interface CapturedResponse {
  url: string
  status: number
  body: unknown
  ok: boolean
}

/**
 * Captures API responses matching the given URL patterns during page navigation.
 * Usage:
 *   const capture = apiCapture(page, ['/api/tickets', '/api/members'])
 *   await page.goto('/tickets')
 *   const results = await capture.collect()
 *   // results['/api/tickets'] => { status: 200, body: [...], ok: true }
 */
export function apiCapture(page: Page, patterns: string[]) {
  const responses = new Map<string, CapturedResponse>()
  const pending: Promise<void>[] = []

  for (const pattern of patterns) {
    const apiPath = pattern.startsWith('/api') ? pattern : `/api${pattern}`
    const promise = page
      .waitForResponse(
        (res) => {
          if (res.request().method() !== 'GET') return false
          const url = new URL(res.url())
          if (pattern.includes('?')) {
            return (url.pathname + url.search).includes(pattern)
          }
          return url.pathname === apiPath
        },
        { timeout: 15_000 },
      )
      .then(async (res) => {
        let body: unknown = null
        try {
          body = await res.json()
        } catch {
          /* non-JSON response */
        }
        responses.set(pattern, {
          url: res.url(),
          status: res.status(),
          body,
          ok: res.ok(),
        })
      })
      .catch(() => {
        responses.set(pattern, {
          url: pattern,
          status: 0,
          body: null,
          ok: false,
        })
      })
    pending.push(promise)
  }

  return {
    async collect(): Promise<Map<string, CapturedResponse>> {
      await Promise.all(pending)
      return responses
    },
  }
}
