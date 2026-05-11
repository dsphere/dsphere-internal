export async function up(knex) {
    // 1. Create knowledge_categories table (hierarchical)
    const hasCategories = await knex.schema.hasTable('knowledge_categories');
    if (!hasCategories) {
        await knex.schema.createTable('knowledge_categories', function (table) {
            table.increments('id').primary();
            table.string('name', 100).notNullable();
            // Use unsigned for self-reference since increments() creates UNSIGNED INT
            table.integer('parent_id').unsigned().nullable().references('id').inTable('knowledge_categories').onDelete('SET NULL');
            table.integer('sort_order').defaultTo(0);
            table.timestamp('created_at').defaultTo(knex.fn.now());
            table.index(['parent_id'], 'idx_knowledge_categories_parent');
        });
    }

    // 2. Create knowledge_tags table
    const hasTags = await knex.schema.hasTable('knowledge_tags');
    if (!hasTags) {
        await knex.schema.createTable('knowledge_tags', function (table) {
            table.increments('id').primary();
            table.string('name', 50).notNullable().unique();
            table.integer('usage_count').defaultTo(0);
            table.timestamp('created_at').defaultTo(knex.fn.now());
        });
    }

    // 3. Create knowledge_entries table
    const hasEntries = await knex.schema.hasTable('knowledge_entries');
    if (!hasEntries) {
        await knex.schema.createTable('knowledge_entries', function (table) {
            table.increments('id').primary();
            table.string('title', 255).notNullable();
            table.text('problem_description').nullable();
            table.text('solution').nullable();
            // Unsigned for reference to increments() id
            table.integer('category_id').unsigned().nullable().references('id').inTable('knowledge_categories').onDelete('SET NULL');
            table.string('product_module', 100).nullable();
            table.enum('severity', ['low', 'medium', 'high', 'critical']).defaultTo('medium');
            table.enum('status', ['draft', 'published', 'archived']).defaultTo('draft');
            // No unsigned for users.id (signed INT in legacy schema)
            table.integer('author_id').notNullable().references('id').inTable('users');
            // No unsigned for customers.id (signed INT in legacy schema)
            table.integer('customer_id').nullable().references('id').inTable('customers').onDelete('SET NULL');
            table.integer('view_count').defaultTo(0);
            table.timestamp('created_at').defaultTo(knex.fn.now());
            table.timestamp('updated_at').defaultTo(knex.fn.now());
            table.timestamp('deleted_at').nullable();
            table.index(['category_id'], 'idx_knowledge_entries_category');
            table.index(['author_id'], 'idx_knowledge_entries_author');
            table.index(['status'], 'idx_knowledge_entries_status');
            table.index(['deleted_at'], 'idx_knowledge_entries_deleted');
            table.index(['created_at'], 'idx_knowledge_entries_created');
        });

        // Add FULLTEXT index with ngram parser for Chinese text search
        // ngram parser is MySQL-specific; omit for MariaDB compatibility
        // MariaDB uses its own built-in CJK tokenizer for InnoDB fulltext.
        await knex.raw(`
            CREATE FULLTEXT INDEX ft_knowledge_content
            ON knowledge_entries(title, problem_description, solution)
        `);
    }

    // 4. Create knowledge_entry_tags junction table
    const hasEntryTags = await knex.schema.hasTable('knowledge_entry_tags');
    if (!hasEntryTags) {
        await knex.schema.createTable('knowledge_entry_tags', function (table) {
            // Unsigned for references to increments() ids
            table.integer('entry_id').unsigned().notNullable().references('id').inTable('knowledge_entries').onDelete('CASCADE');
            table.integer('tag_id').unsigned().notNullable().references('id').inTable('knowledge_tags').onDelete('CASCADE');
            table.primary(['entry_id', 'tag_id']);
        });
    }

    // 5. Create knowledge_versions table
    const hasVersions = await knex.schema.hasTable('knowledge_versions');
    if (!hasVersions) {
        await knex.schema.createTable('knowledge_versions', function (table) {
            table.increments('id').primary();
            // Unsigned for reference to increments() id
            table.integer('entry_id').unsigned().notNullable().references('id').inTable('knowledge_entries').onDelete('CASCADE');
            table.integer('version_number').notNullable();
            table.string('title', 255).notNullable();
            table.text('problem_description').nullable();
            table.text('solution').nullable();
            table.text('change_reason').nullable();
            // No unsigned for users.id (signed INT in legacy schema)
            table.integer('changed_by').notNullable().references('id').inTable('users');
            table.timestamp('created_at').defaultTo(knex.fn.now());
            table.unique(['entry_id', 'version_number'], 'uk_knowledge_versions_entry_version');
            table.index(['entry_id'], 'idx_knowledge_versions_entry');
        });
    }

    // 6. Create knowledge_attachments table
    const hasAttachments = await knex.schema.hasTable('knowledge_attachments');
    if (!hasAttachments) {
        await knex.schema.createTable('knowledge_attachments', function (table) {
            table.increments('id').primary();
            // Unsigned for reference to increments() id
            table.integer('entry_id').unsigned().notNullable().references('id').inTable('knowledge_entries').onDelete('CASCADE');
            table.string('file_name', 255).notNullable();
            table.string('file_path', 500).notNullable();
            table.integer('file_size').notNullable();
            table.string('mime_type', 100).nullable();
            // No unsigned for users.id (signed INT in legacy schema)
            table.integer('uploaded_by').notNullable().references('id').inTable('users');
            table.timestamp('created_at').defaultTo(knex.fn.now());
            table.index(['entry_id'], 'idx_knowledge_attachments_entry');
        });
    }

    // 7. Create knowledge_ai_feedback table (for AI Q&A feedback)
    const hasAiFeedback = await knex.schema.hasTable('knowledge_ai_feedback');
    if (!hasAiFeedback) {
        await knex.schema.createTable('knowledge_ai_feedback', function (table) {
            table.increments('id').primary();
            // Unsigned for reference to increments() id
            table.integer('entry_id').unsigned().nullable().references('id').inTable('knowledge_entries').onDelete('SET NULL');
            table.text('question').notNullable();
            table.text('answer').notNullable();
            table.text('source_entry_ids').nullable();
            table.boolean('is_helpful').nullable();
            // No unsigned for users.id (signed INT in legacy schema)
            table.integer('user_id').notNullable().references('id').inTable('users');
            table.timestamp('created_at').defaultTo(knex.fn.now());
            table.index(['entry_id'], 'idx_knowledge_ai_feedback_entry');
            table.index(['user_id'], 'idx_knowledge_ai_feedback_user');
        });
    }
}

export async function down(knex) {
    // Drop tables in reverse order (respecting foreign key constraints)
    await knex.schema.dropTableIfExists('knowledge_ai_feedback');
    await knex.schema.dropTableIfExists('knowledge_attachments');
    await knex.schema.dropTableIfExists('knowledge_versions');
    await knex.schema.dropTableIfExists('knowledge_entry_tags');
    
    // Drop FULLTEXT index before dropping entries table
    try {
        await knex.raw('ALTER TABLE knowledge_entries DROP INDEX ft_knowledge_content');
    } catch {
        // Index might not exist, ignore error
    }
    
    await knex.schema.dropTableIfExists('knowledge_entries');
    await knex.schema.dropTableIfExists('knowledge_tags');
    await knex.schema.dropTableIfExists('knowledge_categories');
}
