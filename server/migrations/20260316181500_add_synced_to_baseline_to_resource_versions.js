// Add synced_to_baseline flag to license_resource_versions
// Tracks whether an iteration snapshot was synced back to its product line baseline upon release

export const up = function(knex) {
    return knex.schema.alterTable('license_resource_versions', (table) => {
        table.boolean('synced_to_baseline').nullable().defaultTo(null);
    });
};

export const down = function(knex) {
    return knex.schema.alterTable('license_resource_versions', (table) => {
        table.dropColumn('synced_to_baseline');
    });
};
