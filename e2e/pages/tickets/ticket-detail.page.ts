import { type Page, type Locator } from '@playwright/test'

export class TicketDetailPage {
  readonly page: Page
  readonly title: Locator
  readonly statusBadge: Locator
  readonly saveBtn: Locator

  constructor(page: Page) {
    this.page = page
    this.title = page.locator('h1, h2, [data-testid="ticket-title"]').first()
    this.statusBadge = page.locator('[data-testid="ticket-status"], .badge, .status').first()
    this.saveBtn = page.locator('button:has-text("Save"), button:has-text("保存")').first()
  }
}
