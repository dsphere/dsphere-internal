/**
 * Ensure built-in `Employee` role exists (default staff role for HRM import + members).
 * Name is protected from delete/rename via `ROLES_PROTECTED_FROM_DELETE` / role.service.
 * Does not overwrite existing permissions on duplicate.
 */

/** Literal name — kept local so this historical migration still runs if `EMPLOYEE_ROLE_NAME` is removed from config later. */
const EMPLOYEE_ROLE_NAME = 'Employee';

export async function up(knex) {
  await knex.raw(
    `
    INSERT INTO \`roles\` (\`name\`, \`description\`, \`permissions\`, \`created_at\`, \`updated_at\`)
    VALUES (?, ?, ?, NOW(), NOW())
    ON DUPLICATE KEY UPDATE
      \`updated_at\` = NOW()
    `,
    [
      EMPLOYEE_ROLE_NAME,
      'Default staff role; HRM employee import assigns this role to newly created users.',
      JSON.stringify([]),
    ],
  );
}

export async function down() {
  // Intentional no-op: Employee is a protected built-in role — do not delete in rollback.
}
