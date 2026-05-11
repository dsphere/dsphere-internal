// @linked-requirement: PRD 055 v1.2 — 飞书自动化 / AI 周报全局配置
// @coverage: regression（需已登录且具备系统设置「飞书集成」编辑权限）

import { test, expect } from '@playwright/test'

async function skipIfNoFeishuIntegrationEdit(page: import('@playwright/test').Page, testInfo: import('@playwright/test').TestInfo) {
  await page.goto('/settings?tab=FEISHU')
  const editBtn = page.getByTestId('settings-feishu-integration-edit')
  const ok = await editBtn.isVisible().catch(() => false)
  if (!ok) {
    testInfo.skip(true, '当前账号无飞书集成「编辑」入口（需 SETTINGS EDIT + FEISHU Tab）')
  }
}

test.describe('Settings — Feishu automation (AI weekly UI)', () => {
  test('opens 自动化推送 and shows AI weekly controls', async ({ page }, testInfo) => {
    await skipIfNoFeishuIntegrationEdit(page, testInfo)

    await page.getByTestId('settings-feishu-integration-edit').click()
    await page.getByTestId('feishu-settings-tab-automation').click()

    const panel = page.getByTestId('feishu-automation-settings-panel')
    await expect(panel).toBeVisible({ timeout: 20_000 })

    await expect(panel.getByText('AI 周报推送时间')).toBeVisible()
    await expect(panel.getByText('AI 周报指令冷却（秒）')).toBeVisible()
    await expect(panel.locator('input[type="time"]').first()).toBeVisible()
    await expect(panel.locator('input[type="number"]').first()).toBeVisible()
  })

  test('保存配置 sends PUT /feishu/automation/config with cooldown field', async ({ page }, testInfo) => {
    await skipIfNoFeishuIntegrationEdit(page, testInfo)

    await page.getByTestId('settings-feishu-integration-edit').click()
    await page.getByTestId('feishu-settings-tab-automation').click()

    const panel = page.getByTestId('feishu-automation-settings-panel')
    await expect(panel).toBeVisible({ timeout: 20_000 })

    const cooldown = panel.locator('input[type="number"]').first()
    await cooldown.fill('301')

    const responsePromise = page.waitForResponse(
      (res) =>
        res.url().includes('/feishu/automation/config') &&
        res.request().method() === 'PUT' &&
        res.status() >= 200 &&
        res.status() < 300
    )

    await panel.getByRole('button', { name: '保存配置' }).click()
    const res = await responsePromise
    const raw = res.request().postData()
    expect(raw).toBeTruthy()
    const body = JSON.parse(raw as string) as Record<string, string>
    expect(body.feishu_project_ai_weekly_cooldown_sec).toBe('301')
  })
})
