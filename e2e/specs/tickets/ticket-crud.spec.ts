// @linked-requirement: E2E-INIT
// @coverage: smoke

import { test, expect } from '@playwright/test'
import { TicketListPage } from '../../pages/tickets/ticket-list.page'
import { apiCapture } from '../../utils/api-interceptor'

test.describe('Ticket CRUD', () => {
  test('can view ticket list page with healthy API responses @smoke', async ({ page }) => {
    const ticketList = new TicketListPage(page)

    const capture = apiCapture(page, ['/api/tickets'])
    await ticketList.goto()
    const responses = await capture.collect()

    await expect(page).toHaveURL(/\/tickets/)

    const ticketsRes = responses.get('/api/tickets')!
    expect(ticketsRes.status, `GET /api/tickets returned ${ticketsRes.status}, expected 200`).toBe(200)
    expect(ticketsRes.body).toBeTruthy()

    const body = ticketsRes.body as any
    const tickets = Array.isArray(body) ? body : body?.data
    expect(Array.isArray(tickets), 'tickets response should contain an array').toBe(true)

    if (tickets.length > 0) {
      const first = tickets[0]
      expect(first).toHaveProperty('id')
      expect(first).toHaveProperty('title')
      expect(first).toHaveProperty('status')
      expect(first).toHaveProperty('priority')

      await expect(ticketList.ticketTable).toBeVisible()
    }
  })
})
