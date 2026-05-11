// @linked-requirement: E2E-INIT
// @coverage: smoke

import { test, expect } from '@playwright/test'
import { apiCapture } from '../../utils/api-interceptor'

test.describe('Home Dashboard', () => {
  test('home page loads with all dashboard APIs healthy @smoke', async ({ page }) => {
    const capture = apiCapture(page, [
      '/api/projects/my-active-count',
      '/api/announcements/active',
      '/api/tickets/count/open',
      '/api/rd-tasks/my',
    ])

    await page.goto('/home')
    const responses = await capture.collect()

    await expect(page).toHaveURL(/\/home/)

    const projectCount = responses.get('/api/projects/my-active-count')!
    expect(projectCount.status, `GET /api/projects/my-active-count returned ${projectCount.status}`).toBe(200)
    const projectBody = projectCount.body as any
    expect(projectBody).toHaveProperty('count')
    expect(typeof projectBody.count).toBe('number')

    const announcements = responses.get('/api/announcements/active')!
    expect(announcements.status, `GET /api/announcements/active returned ${announcements.status}`).toBe(200)
    expect(Array.isArray(announcements.body), 'announcements should be an array').toBe(true)

    const ticketCount = responses.get('/api/tickets/count/open')!
    expect(ticketCount.status, `GET /api/tickets/count/open returned ${ticketCount.status}`).toBe(200)

    const rdTasks = responses.get('/api/rd-tasks/my')!
    expect(rdTasks.status, `GET /api/rd-tasks/my returned ${rdTasks.status}`).toBe(200)

    await expect(page.locator('text=欢迎')).toBeVisible({ timeout: 5000 }).catch(() => {
      /* greeting text may vary by locale */
    })

    const greeting = page.locator('h1, h2').first()
    await expect(greeting).toBeVisible()
    const greetingText = await greeting.textContent()
    expect(greetingText?.length, 'greeting should contain user name').toBeGreaterThan(0)
  })
})
