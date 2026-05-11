/**
 * Create QA environment and account tables.
 */
export async function up(knex) {
    const envExists = await knex.schema.hasTable('qa_test_environments');
    if (!envExists) {
        await knex.schema.createTable('qa_test_environments', (table) => {
            table.string('id', 36).primary();
            table.string('name', 255).notNullable();
            table.string('type', 64).notNullable().defaultTo('dsphere workspace');
            table.string('address', 1000).nullable();
            table.string('status', 32).notNullable().defaultTo('usable');
            table.text('description').nullable();
            table.integer('created_by').nullable();
            table.integer('updated_by').nullable();
            table.timestamp('created_at').defaultTo(knex.fn.now());
            table.timestamp('updated_at').defaultTo(knex.fn.now());

            table.index('name', 'idx_qa_test_environments_name');
            table.index('status', 'idx_qa_test_environments_status');
            table.index('updated_at', 'idx_qa_test_environments_updated_at');
        });

        try {
            await knex.raw(`
                ALTER TABLE qa_test_environments
                ADD CONSTRAINT qa_test_environments_ibfk_1
                FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
            `);
        } catch {}

        try {
            await knex.raw(`
                ALTER TABLE qa_test_environments
                ADD CONSTRAINT qa_test_environments_ibfk_2
                FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE SET NULL
            `);
        } catch {}
    }

    const accountExists = await knex.schema.hasTable('qa_test_environment_accounts');
    if (!accountExists) {
        await knex.schema.createTable('qa_test_environment_accounts', (table) => {
            table.string('id', 36).primary();
            table.string('environment_id', 36).notNullable();
            table.string('account_name', 255).notNullable();
            table.text('account_password').notNullable();
            table.text('description').nullable();
            table.integer('created_by').nullable();
            table.integer('updated_by').nullable();
            table.timestamp('created_at').defaultTo(knex.fn.now());
            table.timestamp('updated_at').defaultTo(knex.fn.now());

            table.index('environment_id', 'idx_qa_env_accounts_environment_id');
            table.index('account_name', 'idx_qa_env_accounts_account_name');
            table.index('updated_at', 'idx_qa_env_accounts_updated_at');
        });

        try {
            await knex.raw(`
                ALTER TABLE qa_test_environment_accounts
                ADD CONSTRAINT qa_test_environment_accounts_ibfk_1
                FOREIGN KEY (environment_id) REFERENCES qa_test_environments(id) ON DELETE CASCADE
            `);
        } catch {}

        try {
            await knex.raw(`
                ALTER TABLE qa_test_environment_accounts
                ADD CONSTRAINT qa_test_environment_accounts_ibfk_2
                FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
            `);
        } catch {}

        try {
            await knex.raw(`
                ALTER TABLE qa_test_environment_accounts
                ADD CONSTRAINT qa_test_environment_accounts_ibfk_3
                FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE SET NULL
            `);
        } catch {}
    }
}

export async function down(knex) {
    await knex.schema.dropTableIfExists('qa_test_environment_accounts');
    await knex.schema.dropTableIfExists('qa_test_environments');
}
