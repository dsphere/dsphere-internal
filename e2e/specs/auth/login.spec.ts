// @linked-requirement: E2E-INIT
// @coverage: smoke

import { test, expect } from '@playwright/test'
import { LoginPage } from '../../pages/login.page'
import { testUser } from '../../fixtures/test-user'

test.describe('Login Flow', () => {
  test.use({ storageState: { cookies: [], origins: [] } })

  test('user can login via OTP and get valid user session @smoke @critical', async ({ page }) => {
    const loginPage = new LoginPage(page)
    await loginPage.goto()

    const sendCodePromise = page.waitForResponse(
      resp => resp.url().includes('/api/auth/send-code') && resp.request().method() === 'POST'
    )
    const verifyCodePromise = page.waitForResponse(
      resp => resp.url().includes('/api/auth/verify-code') && resp.request().method() === 'POST'
    )

    await loginPage.loginWithOTP(testUser.email, testUser.otp)

    const sendCodeRes = await sendCodePromise
    expect(sendCodeRes.status(), `POST /api/auth/send-code returned ${sendCodeRes.status()}`).toBe(200)

    const verifyCodeRes = await verifyCodePromise
    expect(verifyCodeRes.status(), `POST /api/auth/verify-code returned ${verifyCodeRes.status()}`).toBe(200)

    const verifyBody = await verifyCodeRes.json()
    expect(verifyBody).toHaveProperty('id')
    expect(verifyBody).toHaveProperty('email')
    expect(verifyBody).toHaveProperty('name')
    expect(verifyBody).toHaveProperty('role')
    expect(verifyBody).toHaveProperty('permissions')
    expect(Array.isArray(verifyBody.permissions), 'permissions should be an array').toBe(true)

    await expect(page).toHaveURL(/\/home/)
  })

  test('login fails with invalid OTP @smoke', async ({ page }) => {
    const loginPage = new LoginPage(page)
    await loginPage.goto()

    const verifyPromise = page.waitForResponse(
      resp => resp.url().includes('/api/auth/verify-code') && resp.request().method() === 'POST'
    )

    await loginPage.loginWithOTP(testUser.email, '000000')

    const verifyRes = await verifyPromise
    expect([400, 401]).toContain(verifyRes.status())

    await expect(page.locator('.bg-red-50, [role="alert"]')).toBeVisible()
    await expect(page).not.toHaveURL(/\/home/)
  })
})
