/**
 * Who published each version of an approval flow definition (nullable for legacy rows).
 * FK name matches init_v5.sql + Prisma `approval_flow_definitions_published_by_user_fk`.
 *
 * @param { import("knex").Knex } knex
 */
export async function up(knex) {
  await knex.raw(`
    ALTER TABLE \`approval_flow_definitions\`
    ADD COLUMN \`published_by_user_id\` INT NULL,
    ADD CONSTRAINT \`approval_flow_definitions_published_by_user_fk\`
      FOREIGN KEY (\`published_by_user_id\`) REFERENCES \`users\` (\`id\`) ON DELETE SET NULL
  `);
}

export async function down(knex) {
  await knex.raw(
    'ALTER TABLE `approval_flow_definitions` DROP FOREIGN KEY `approval_flow_definitions_published_by_user_fk`'
  );
  await knex.schema.alterTable('approval_flow_definitions', (table) => {
    table.dropColumn('published_by_user_id');
  });
}
