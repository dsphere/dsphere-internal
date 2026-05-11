/**
 * Implicit baseline role for all authenticated users (see document-prd/modules/access-control/prd.md).
 * Permissions JSON starts empty; extend via admin UI / future migrations.
 */

export const up = async function (knex) {
  await knex.raw(
    `
    INSERT INTO \`roles\` (\`name\`, \`description\`, \`permissions\`, \`created_at\`, \`updated_at\`)
    VALUES (?, ?, ?, NOW(), NOW())
    ON DUPLICATE KEY UPDATE
      \`description\` = VALUES(\`description\`),
      \`updated_at\` = NOW()
    `,
    ['LoggedInUser', 'Implicit baseline for all authenticated users', JSON.stringify([])],
  );
};

export const down = async function (knex) {
  await knex('roles').where({ name: 'LoggedInUser' }).del();
};
