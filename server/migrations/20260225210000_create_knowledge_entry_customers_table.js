export async function up(knex) {
    // 1. Create knowledge_entry_customers junction table
    const hasEntryCustomers = await knex.schema.hasTable('knowledge_entry_customers');
    if (!hasEntryCustomers) {
        await knex.schema.createTable('knowledge_entry_customers', function (table) {
            // Unsigned for references to increments() ids
            table.integer('entry_id').unsigned().notNullable().references('id').inTable('knowledge_entries').onDelete('CASCADE');
            // No unsigned for customers.id (signed INT in legacy schema)
            table.integer('customer_id').notNullable().references('id').inTable('customers').onDelete('CASCADE');
            table.primary(['entry_id', 'customer_id']);
            table.index(['entry_id'], 'idx_knowledge_entry_customers_entry');
            table.index(['customer_id'], 'idx_knowledge_entry_customers_customer');
        });

        // Migrate existing data if any
        const existingEntries = await knex('knowledge_entries').whereNotNull('customer_id').select('id', 'customer_id');
        if (existingEntries.length > 0) {
            const batchInsert = existingEntries.map(entry => ({
                entry_id: entry.id,
                customer_id: entry.customer_id
            }));
            await knex('knowledge_entry_customers').insert(batchInsert);
        }
    }

    // 2. Drop customer_id column from knowledge_entries
    const hasCustomerId = await knex.schema.hasColumn('knowledge_entries', 'customer_id');
    if (hasCustomerId) {
        await knex.schema.alterTable('knowledge_entries', function (table) {
            table.dropForeign(['customer_id']); // Drop FK first
            table.dropColumn('customer_id');
        });
    }
}

export async function down(knex) {
    // 1. Add customer_id column back to knowledge_entries
    const hasCustomerId = await knex.schema.hasColumn('knowledge_entries', 'customer_id');
    if (!hasCustomerId) {
        await knex.schema.alterTable('knowledge_entries', function (table) {
            table.integer('customer_id').nullable().references('id').inTable('customers').onDelete('SET NULL');
        });
        
        // Restore data (pick the first customer if multiple)
        // This is lossy but acceptable for rollback
        const entryCustomers = await knex('knowledge_entry_customers').select('entry_id', 'customer_id');
        for (const ec of entryCustomers) {
            // Update one by one or use a more complex query
            await knex('knowledge_entries')
                .where('id', ec.entry_id)
                .update({ customer_id: ec.customer_id });
        }
    }

    // 2. Drop knowledge_entry_customers table
    await knex.schema.dropTableIfExists('knowledge_entry_customers');
}
