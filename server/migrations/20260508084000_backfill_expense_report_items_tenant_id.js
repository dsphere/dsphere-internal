/**
 * Backfill tenant_id for expense_report_items from related entities.
 *
 * Root cause:
 * - Legacy report-item rows were created without tenant_id.
 * - New writes now set tenant_id in service-layer create.
 *
 * This migration repairs existing rows by inheriting tenant scope from:
 * 1) linked expense_reports
 * 2) linked invoices (for any leftovers)
 */

export const up = async function (knex) {
  await knex.raw(`
    UPDATE expense_report_items eri
    INNER JOIN expense_reports er ON er.id = eri.report_id
    SET eri.tenant_id = er.tenant_id
    WHERE eri.tenant_id IS NULL
      AND er.tenant_id IS NOT NULL
  `);

  await knex.raw(`
    UPDATE expense_report_items eri
    INNER JOIN invoices i ON i.id = eri.invoice_id
    SET eri.tenant_id = i.tenant_id
    WHERE eri.tenant_id IS NULL
      AND i.tenant_id IS NOT NULL
  `);
};

export const down = async function () {
  // Irreversible data backfill: keep tenant_id values intact.
};
