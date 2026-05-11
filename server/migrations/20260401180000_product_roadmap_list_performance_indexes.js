/**
 * Indexes for product list queries:
 * - product_roadmaps: ORDER BY updated_at DESC (getRoadmaps)
 * - product_iterations: filter by status + ORDER BY created_at (paginated iteration list)
 */
export const up = async function up(knex) {
    await knex.raw(
        'ALTER TABLE `product_roadmaps` ADD INDEX `product_roadmaps_updated_at_index` (`updated_at`)'
    );
    await knex.raw(
        'ALTER TABLE `product_iterations` ADD INDEX `idx_iterations_status_created_at` (`status`, `created_at`)'
    );
};

export const down = async function down(knex) {
    await knex.raw('ALTER TABLE `product_iterations` DROP INDEX `idx_iterations_status_created_at`');
    await knex.raw('ALTER TABLE `product_roadmaps` DROP INDEX `product_roadmaps_updated_at_index`');
};
