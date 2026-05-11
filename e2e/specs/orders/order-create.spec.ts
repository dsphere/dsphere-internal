// @linked-requirement: E2E-INIT
// @coverage: smoke

import { test, expect } from '@playwright/test'
import { OrderListPage } from '../../pages/orders/order-list.page'
import { apiCapture } from '../../utils/api-interceptor'

test.describe('Order List', () => {
  test('can view order list page with healthy API responses @smoke', async ({ page }) => {
    const orderList = new OrderListPage(page)

    const capture = apiCapture(page, ['/api/orders', '/api/customers'])
    await orderList.goto()
    const responses = await capture.collect()

    await expect(page).toHaveURL(/\/sales\/orders/)

    const ordersRes = responses.get('/api/orders')!
    expect(ordersRes.status, `GET /api/orders returned ${ordersRes.status}, expected 200`).toBe(200)
    expect(ordersRes.body).toBeTruthy()
    const orders = ordersRes.body as any[]
    expect(Array.isArray(orders), 'orders response should be an array').toBe(true)

    if (orders.length > 0) {
      const first = orders[0]
      expect(first).toHaveProperty('id')
      expect(first).toHaveProperty('projectName')
      expect(first).toHaveProperty('orderType')
      expect(first).toHaveProperty('totalPrice')

      await expect(orderList.orderTable).toBeVisible()
    }

    const customersRes = responses.get('/api/customers')!
    expect(customersRes.status, `GET /api/customers returned ${customersRes.status}, expected 200`).toBe(200)
    const customers = customersRes.body as any[]
    expect(Array.isArray(customers), 'customers response should be an array').toBe(true)
  })
})
