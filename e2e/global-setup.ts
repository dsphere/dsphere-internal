import { chromium, type FullConfig } from '@playwright/test'
import * as dotenv from 'dotenv'
import * as path from 'path'
import * as fs from 'fs'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

async function globalSetup(config: FullConfig) {
  dotenv.config({ path: path.resolve(__dirname, '.env.e2e') })

  const baseURL = process.env.E2E_BASE_URL ?? 'http://localhost:3001'
  const email = process.env.E2E_TEST_EMAIL
  const otp = process.env.E2E_TEST_OTP

  if (!email || !otp) {
    throw new Error(
      'E2E_TEST_EMAIL and E2E_TEST_OTP must be set in e2e/.env.e2e'
    )
  }

  const authDir = path.resolve(__dirname, '.auth')
  if (!fs.existsSync(authDir)) {
    fs.mkdirSync(authDir, { recursive: true })
  }

  const browser = await chromium.launch()
  const context = await browser.newContext()
  const page = await context.newPage()

  await page.goto(`${baseURL}/login`)

  await page.locator('[data-testid="email-input"]').fill(email)
  await page.locator('[data-testid="send-code-btn"]').click()

  await page.locator('[data-testid="otp-input"]').waitFor({ state: 'visible' })
  await page.locator('[data-testid="otp-input"]').fill(otp)
  await page.locator('[data-testid="verify-btn"]').click()

  await page.waitForURL('**/home')

  await context.storageState({ path: path.resolve(authDir, 'state.json') })
  await browser.close()
}

export default globalSetup
