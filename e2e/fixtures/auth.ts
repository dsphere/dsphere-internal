import { test as base } from '@playwright/test'

export const test = base.extend({
  // All tests automatically use the authenticated storageState
  // configured in playwright.config.ts — no custom fixture needed.
  // This file exists as an extension point for future auth scenarios
  // (e.g., multi-role testing, unauthenticated tests).
})

export { expect } from '@playwright/test'
