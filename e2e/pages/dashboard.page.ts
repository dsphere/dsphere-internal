import { type Page, type Locator } from '@playwright/test'

export class DashboardPage {
  readonly page: Page
  readonly heading: Locator
  readonly navSidebar: Locator

  constructor(page: Page) {
    this.page = page
    this.heading = page.locator('h1, h2').first()
    this.navSidebar = page.locator('nav, [role="navigation"]').first()
  }

  async goto() {
    await this.page.goto('/home')
  }

  async navigateTo(path: string) {
    await this.page.goto(path)
  }
}
