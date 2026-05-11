/**
 * Migration: Create customer_requirements table
 * Date: 2026-02-14 15:26:00
 * Description: Create customer_requirements table to store general customer feature requests/needs (not tied to tickets)
 */

export const up = async function (knex) {
    const [rows] = await knex.raw(`
        SELECT DATA_TYPE, COLUMN_TYPE, CHARACTER_MAXIMUM_LENGTH 
        FROM INFORMATION_SCHEMA.COLUMNS 
        WHERE TABLE_SCHEMA = DATABASE() 
          AND TABLE_NAME = 'users' 
          AND COLUMN_NAME = 'id'
    `);
    const userIdInfo = Array.isArray(rows) && rows.length ? rows[0] : null;
    const isUserIdInteger = userIdInfo && (userIdInfo.DATA_TYPE.includes('int'));
    const isUserIdUnsigned = isUserIdInteger && userIdInfo.COLUMN_TYPE.includes('unsigned');
    const isUserIdString = userIdInfo && (userIdInfo.DATA_TYPE.includes('char') || userIdInfo.DATA_TYPE.includes('varchar'));
    const exists = await knex.schema.hasTable('customer_requirements');
    if (!exists) {
        await knex.schema.createTable('customer_requirements', function (table) {
            table.string('id', 36).primary();
            table.string('title', 500).notNullable();
            table.text('description').nullable();
            table.string('priority', 20).defaultTo('Medium');
            table.string('status', 50).defaultTo('Pending');
            table.json('customer_ids').nullable();
            table.date('expected_delivery_date').nullable();
            table.json('product_line_ids').nullable();
            table.json('product_requirement_ids').nullable();
            if (isUserIdInteger) {
                const col = table.integer('created_by').nullable();
                if (isUserIdUnsigned) col.unsigned();
            } else if (isUserIdString) {
                table.string('created_by', userIdInfo.CHARACTER_MAXIMUM_LENGTH || 36).nullable();
            } else {
                table.string('created_by', 36).nullable();
            }
            table.string('created_by_name', 100).nullable();
            table.timestamp('created_at').defaultTo(knex.fn.now());
            table.timestamp('updated_at').defaultTo(knex.fn.now());
            table.index('status', 'idx_customer_requirements_status');
            table.index('priority', 'idx_customer_requirements_priority');
            table.index('created_at', 'idx_customer_requirements_created_at');
        });
        try {
            await knex.schema.alterTable('customer_requirements', function (table) {
                table.foreign('created_by').references('id').inTable('users').onDelete('SET NULL');
            });
        } catch {
            // ignore if foreign key already exists
        }
    } else {
        await knex.schema.alterTable('customer_requirements', function (table) {
            if (isUserIdInteger) {
                const col = table.integer('created_by').nullable().alter();
                if (isUserIdUnsigned) col.unsigned();
            } else if (isUserIdString) {
                table.string('created_by', userIdInfo.CHARACTER_MAXIMUM_LENGTH || 36).nullable().alter();
            } else {
                table.string('created_by', 36).nullable().alter();
            }
        });
        try {
            await knex.schema.alterTable('customer_requirements', function (table) {
                table.dropForeign('created_by', 'customer_requirements_created_by_foreign');
            });
        } catch {
            // ignore if foreign key already exists
        }
        try {
            await knex.schema.alterTable('customer_requirements', function (table) {
                table.foreign('created_by').references('id').inTable('users').onDelete('SET NULL');
            });
        } catch {
            // ignore if foreign key already exists
        }
    }
};

export const down = function (knex) {
    return knex.schema.dropTableIfExists('customer_requirements');
};
