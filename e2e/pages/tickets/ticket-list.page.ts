import { type Page, type Locator } from '@playwright/test'

export class TicketListPage {
  readonly page: Page
  readonly createBtn: Locator
  readonly ticketTable: Locator
  readonly searchInput: Locator

  constructor(page: Page) {
    this.page = page
    this.createBtn = page.locator('button:has-text("Create"), button:has-text("新建"), button:has-text("New")')
    this.ticketTable = page.locator('table, [role="grid"]').first()
    this.searchInput = page.locator('input[placeholder*="search" i], input[placeholder*="搜索"]').first()
  }

  async goto() {
    await this.page.goto('/tickets')
  }

  async clickCreate() {
    await this.createBtn.click()
  }

  async search(keyword: string) {
    await this.searchInput.fill(keyword)
  }
}
