import { type Page, type Locator } from '@playwright/test'

export class MemberListPage {
  readonly page: Page
  readonly memberTable: Locator
  readonly searchInput: Locator

  constructor(page: Page) {
    this.page = page
    this.memberTable = page.locator('table, [role="grid"]').first()
    this.searchInput = page.locator('input[placeholder*="search" i], input[placeholder*="搜索"]').first()
  }

  async goto() {
    await this.page.goto('/members')
  }

  async search(keyword: string) {
    await this.searchInput.fill(keyword)
  }
}
