import {
  getExpensesMarkdownSkillSchemas,
  resetExpensesMarkdownLoaderCacheForTests,
} from './expensesApiMarkdown.loader.js';
import {
  getInvoicesMarkdownSkillSchemas,
  resetInvoicesMarkdownLoaderCacheForTests,
} from './invoicesApiMarkdown.loader.js';
import {
  getLoansWriteoffsMarkdownSkillSchemas,
  resetLoansWriteoffsMarkdownLoaderCacheForTests,
} from './loansWriteoffsApiMarkdown.loader.js';
import {
  getCounterpartiesMarkdownSkillSchemas,
  resetCounterpartiesMarkdownLoaderCacheForTests,
} from './counterpartiesApiMarkdown.loader.js';

describe('finance/counterparty markdown loaders', () => {
  beforeEach(() => {
    resetExpensesMarkdownLoaderCacheForTests();
    resetInvoicesMarkdownLoaderCacheForTests();
    resetLoansWriteoffsMarkdownLoaderCacheForTests();
    resetCounterpartiesMarkdownLoaderCacheForTests();
  });

  test('loads expenses schemas', () => {
    const schemas = getExpensesMarkdownSkillSchemas();
    expect(schemas['expenses.list_claims']).toBeTruthy();
    expect(schemas['expenses.update_category']).toBeTruthy();
  });

  test('loads invoices schemas', () => {
    const schemas = getInvoicesMarkdownSkillSchemas();
    expect(schemas['invoices.list_invoices']).toBeTruthy();
    expect(schemas['invoices.update_invoice']).toBeTruthy();
  });

  test('loads loans_writeoffs schemas', () => {
    const schemas = getLoansWriteoffsMarkdownSkillSchemas();
    expect(schemas['loans_writeoffs.list_advances']).toBeTruthy();
    expect(schemas['loans_writeoffs.reject_writeoff']).toBeTruthy();
  });

  test('loads counterparties schemas', () => {
    const schemas = getCounterpartiesMarkdownSkillSchemas();
    expect(schemas['counterparties.list_entities']).toBeTruthy();
    expect(schemas['counterparties.update_account']).toBeTruthy();
  });
});
