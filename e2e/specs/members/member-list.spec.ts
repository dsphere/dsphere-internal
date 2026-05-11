// @linked-requirement: E2E-INIT
// @coverage: smoke

import { test, expect } from '@playwright/test'
import { MemberListPage } from '../../pages/members/member-list.page'
import { apiCapture } from '../../utils/api-interceptor'

test.describe('Member List', () => {
  test('can view member list page with healthy API responses @smoke', async ({ page }) => {
    const memberList = new MemberListPage(page)

    const capture = apiCapture(page, ['/api/members', '/api/teams', '/api/roles'])
    await memberList.goto()
    const responses = await capture.collect()

    await expect(page).toHaveURL(/\/members/)

    const membersRes = responses.get('/api/members')!
    expect(membersRes.status, `GET /api/members returned ${membersRes.status}, expected 200`).toBe(200)
    expect(membersRes.body).toBeTruthy()
    const members = membersRes.body as any[]
    expect(Array.isArray(members), 'members response should be an array').toBe(true)
    expect(members.length, 'members list should not be empty').toBeGreaterThan(0)

    const first = members[0]
    expect(first).toHaveProperty('id')
    expect(first).toHaveProperty('name')
    expect(first).toHaveProperty('email')

    await expect(memberList.memberTable).toBeVisible()

    const teamsRes = responses.get('/api/teams')!
    expect(teamsRes.status, `GET /api/teams returned ${teamsRes.status}, expected 200`).toBe(200)
    expect(Array.isArray(teamsRes.body), 'teams response should be an array').toBe(true)

    const rolesRes = responses.get('/api/roles')!
    expect(rolesRes.status, `GET /api/roles returned ${rolesRes.status}, expected 200`).toBe(200)
    expect(Array.isArray(rolesRes.body), 'roles response should be an array').toBe(true)
  })
})
