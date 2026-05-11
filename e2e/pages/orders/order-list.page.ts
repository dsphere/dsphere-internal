import { type Page, type Locator } from '@playwright/test'

export class OrderListPage {
  readonly page: Page
  readonly createBtn: Locator
  readonly orderTable: Locator

  constructor(page: Page) {
    this.page = page
    this.createBtn = page.locator('button:has-text("Create"), button:has-text("新建"), button:has-text("New")')
    this.orderTable = page.locator('table, [role="grid"]').first()
  }

  async goto() {
    await this.page.goto('/sales/orders')
  }

  async clickCreate() {
    await this.createBtn.click()
  }
}
