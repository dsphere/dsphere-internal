// @linked-requirement: E2E-INIT
// @coverage: smoke

import { test, expect } from '@playwright/test'
import { RDTaskPage } from '../../pages/rd-projects/rd-task.page'
import { apiCapture } from '../../utils/api-interceptor'

test.describe('RD Project List', () => {
  test('can view RD projects page with healthy API responses @smoke', async ({ page }) => {
    const rdPage = new RDTaskPage(page)

    const capture = apiCapture(page, ['/api/rd-projects'])
    await rdPage.goto()
    const responses = await capture.collect()

    await expect(page).toHaveURL(/\/rdprojects/)

    const rdRes = responses.get('/api/rd-projects')!
    expect(rdRes.status, `GET /api/rd-projects returned ${rdRes.status}, expected 200`).toBe(200)
    expect(rdRes.body).toBeTruthy()
    const projects = rdRes.body as any[]
    expect(Array.isArray(projects), 'rd-projects response should be an array').toBe(true)

    if (projects.length > 0) {
      const first = projects[0]
      expect(first).toHaveProperty('id')
      expect(first).toHaveProperty('name')
      expect(first).toHaveProperty('status')
      expect(first).toHaveProperty('priority')

      await expect(rdPage.taskList).toBeVisible()
    }
  })
})
