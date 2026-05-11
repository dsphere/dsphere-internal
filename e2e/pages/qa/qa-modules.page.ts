import { type Page, type Locator } from '@playwright/test'

export class QAModulesPage {
  readonly page: Page
  readonly heading: Locator
  readonly modulesTabButton: Locator
  readonly productLineSelect: Locator
  readonly syncButton: Locator
  readonly addRootButton: Locator
  readonly moduleTree: Locator
  readonly emptyState: Locator

  constructor(page: Page) {
    this.page = page
    this.heading = page.locator('h2').filter({ hasText: /Module Management|模块管理/ })
    this.modulesTabButton = page.getByRole('button', { name: /Module Management|模块管理/ })
    this.productLineSelect = page.locator('[class*="ComboBox"], [role="combobox"]').first()
    this.syncButton = page.getByRole('button', { name: /Sync|同步|Updates Available|有更新可同步|Synced|已同步/ })
    this.addRootButton = page.getByRole('button', { name: /Add Root Module|新增根模块/ })
    this.moduleTree = page.locator('.space-y-0\\.5')
    this.emptyState = page.locator('text=/No modules found|暂无模块数据/')
  }

  async goto() {
    await this.page.goto('/qa?tab=modules')
  }

  async selectModulesTab() {
    await this.modulesTabButton.click()
  }

  getModuleRow(name: string): Locator {
    return this.page.locator('.group').filter({ hasText: name })
  }

  getEditButton(moduleName: string): Locator {
    return this.getModuleRow(moduleName).getByTitle(/Edit|编辑/)
  }

  getDeleteButton(moduleName: string): Locator {
    return this.getModuleRow(moduleName).getByTitle(/Delete|删除/)
  }

  getAddChildButton(moduleName: string): Locator {
    return this.getModuleRow(moduleName).getByTitle(/Add Sub-module|新增子模块/)
  }
}
