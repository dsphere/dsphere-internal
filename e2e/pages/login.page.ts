import { type Page, type Locator } from '@playwright/test'

export class LoginPage {
  readonly page: Page
  readonly emailInput: Locator
  readonly sendCodeBtn: Locator
  readonly otpInput: Locator
  readonly verifyBtn: Locator

  constructor(page: Page) {
    this.page = page
    this.emailInput = page.locator('[data-testid="email-input"]')
    this.sendCodeBtn = page.locator('[data-testid="send-code-btn"]')
    this.otpInput = page.locator('[data-testid="otp-input"]')
    this.verifyBtn = page.locator('[data-testid="verify-btn"]')
  }

  async goto() {
    await this.page.goto('/login')
  }

  async sendCode(email: string) {
    await this.emailInput.fill(email)
    await this.sendCodeBtn.click()
  }

  async verifyCode(code: string) {
    await this.otpInput.waitFor({ state: 'visible' })
    await this.otpInput.fill(code)
    await this.verifyBtn.click()
  }

  async loginWithOTP(email: string, code: string) {
    await this.sendCode(email)
    await this.verifyCode(code)
  }
}
