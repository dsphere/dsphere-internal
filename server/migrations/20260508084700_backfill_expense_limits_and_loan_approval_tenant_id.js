/**
 * Backfill tenant_id for:
 * - expense_limits
 * - employee_loan_advance_approvals
 *
 * Sources:
 * - expense_limits.tenant_id <- expense_categories.tenant_id
 * - employee_loan_advance_approvals.tenant_id <- employee_loan_advances.tenant_id
 */

export const up = async function (knex) {
  await knex.raw(`
    UPDATE expense_limits el
    INNER JOIN expense_categories ec ON ec.id = el.category_id
    SET el.tenant_id = ec.tenant_id
    WHERE el.tenant_id IS NULL
      AND ec.tenant_id IS NOT NULL
  `);

  await knex.raw(`
    UPDATE employee_loan_advance_approvals laa
    INNER JOIN employee_loan_advances ela ON ela.id = laa.advance_id
    SET laa.tenant_id = ela.tenant_id
    WHERE laa.tenant_id IS NULL
      AND ela.tenant_id IS NOT NULL
  `);
};

export const down = async function () {
  // Irreversible data backfill.
};
