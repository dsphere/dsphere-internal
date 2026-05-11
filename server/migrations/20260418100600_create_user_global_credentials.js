/**
 * Create user_global_credentials table — separates login credentials
 * from per-tenant user membership rows.
 *
 * One row per real-world person (keyed by email). Password changes and OTP
 * requests apply once here and automatically cover all of that person's
 * tenant memberships. The users table retains password_hash/salt during the
 * transition; they will be dropped in Phase 8 after migration is confirmed.
 */
export const up = async function up(knex) {
    const exists = await knex.schema.hasTable('user_global_credentials');
    if (exists) return;

    await knex.schema.createTable('user_global_credentials', (table) => {
        table.string('email', 255).notNullable().primary();
        table.string('password_hash', 255).nullable();
        table.string('salt', 255).nullable();
        table.string('login_otp', 20).nullable();
        table.dateTime('login_otp_expires_at').nullable();
        table.timestamp('created_at').defaultTo(knex.fn.now());
        table.timestamp('updated_at').defaultTo(knex.fn.now());
    });
};

export const down = async function down(knex) {
    await knex.schema.dropTableIfExists('user_global_credentials');
};
