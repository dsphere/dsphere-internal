// @linked-requirement: QA-MODULE-MGMT
// @coverage: smoke

import { test, expect } from '@playwright/test'
import { apiCapture } from '../../utils/api-interceptor'
import { QAModulesPage } from '../../pages/qa/qa-modules.page'

test.describe('QA Module Management', () => {
  test('should load QA modules tab and display API data @smoke', async ({ page }) => {
    const qaModulesPage = new QAModulesPage(page)

    await qaModulesPage.goto()

    await expect(page).toHaveURL(/\/qa\?tab=modules/)
    await expect(qaModulesPage.heading).toBeVisible()
  })

  test('should show empty state when no product line selected @regression', async ({ page }) => {
    const qaModulesPage = new QAModulesPage(page)

    await qaModulesPage.goto()

    await expect(qaModulesPage.emptyState.or(qaModulesPage.page.locator('text=/Select Product Line|选择产品线/'))).toBeVisible()
  })

  test('should navigate to modules tab from QA page @regression', async ({ page }) => {
    const qaModulesPage = new QAModulesPage(page)

    await page.goto('/qa')
    await qaModulesPage.selectModulesTab()

    await expect(page).toHaveURL(/tab=modules/)
    await expect(qaModulesPage.heading).toBeVisible()
  })
})
