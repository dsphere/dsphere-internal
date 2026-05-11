/**
 * Create normalized product-line API list tables for Postman-style catalogs.
 * - product_line_api_nodes: collection/folder/request tree
 * - product_line_api_requests: protocol-specific request details for request nodes
 */

export const up = async function (knex) {
    const hasNodesTable = await knex.schema.hasTable('product_line_api_nodes');
    if (!hasNodesTable) {
        await knex.schema.createTable('product_line_api_nodes', function (table) {
            table.string('id', 36).primary();
            table.string('product_line_id', 36).notNullable();
            table.string('parent_id', 36).nullable();
            table.string('node_type', 20).notNullable();
            table.string('name', 255).notNullable();
            table.integer('sort_order').notNullable().defaultTo(0);
            table.timestamp('created_at').defaultTo(knex.fn.now());
            table.timestamp('updated_at').defaultTo(knex.fn.now());

            table.foreign('product_line_id').references('id').inTable('product_lines').onDelete('CASCADE').onUpdate('CASCADE');
            table.foreign('parent_id').references('id').inTable('product_line_api_nodes').onDelete('CASCADE').onUpdate('CASCADE');

            table.index(['product_line_id'], 'idx_product_line_api_nodes_product_line_id');
            table.index(['parent_id'], 'idx_product_line_api_nodes_parent_id');
            table.index(['node_type'], 'idx_product_line_api_nodes_node_type');
            table.index(['product_line_id', 'sort_order'], 'idx_product_line_api_nodes_sort_order');
        });
    }

    const hasRequestsTable = await knex.schema.hasTable('product_line_api_requests');
    if (!hasRequestsTable) {
        await knex.schema.createTable('product_line_api_requests', function (table) {
            table.bigIncrements('id').primary();
            table.string('node_id', 36).notNullable().unique();
            table.string('protocol', 20).notNullable();
            table.string('http_method', 16).nullable();
            table.text('request_url').nullable();
            table.text('description').nullable();
            table.json('query_params').nullable();
            table.json('request_headers').nullable();
            table.json('http_body').nullable();
            table.text('ws_connect_payload').nullable();
            table.text('ws_message_template').nullable();
            table.timestamp('created_at').defaultTo(knex.fn.now());
            table.timestamp('updated_at').defaultTo(knex.fn.now());

            table.foreign('node_id').references('id').inTable('product_line_api_nodes').onDelete('CASCADE').onUpdate('CASCADE');

            table.index(['protocol'], 'idx_product_line_api_requests_protocol');
        });
    }
};

export const down = async function (knex) {
    await knex.schema.dropTableIfExists('product_line_api_requests');
    await knex.schema.dropTableIfExists('product_line_api_nodes');
};
