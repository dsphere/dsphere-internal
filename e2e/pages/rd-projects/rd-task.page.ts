import { type Page, type Locator } from '@playwright/test'

export class RDTaskPage {
  readonly page: Page
  readonly createBtn: Locator
  readonly taskList: Locator

  constructor(page: Page) {
    this.page = page
    this.createBtn = page.locator('button:has-text("Create"), button:has-text("新建"), button:has-text("New")')
    this.taskList = page.locator('table, [role="grid"], .task-list').first()
  }

  async goto() {
    await this.page.goto('/rdprojects')
  }

  async clickCreate() {
    await this.createBtn.click()
  }
}
