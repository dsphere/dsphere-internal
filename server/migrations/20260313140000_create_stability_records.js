/**
 * Compatibility placeholder migration.
 *
 * This filename must remain present because it exists in environments where the
 * migration has already been recorded in knex_migrations.
 *
 * The Production Safety module was removed from the product; this migration is
 * intentionally a no-op to avoid recreating retired schema on fresh databases
 * while keeping migration history consistent.
 */

export const up = async function up() {
  // no-op (retired migration kept for knex migration chain integrity)
};

export const down = async function down() {
  // no-op
};
