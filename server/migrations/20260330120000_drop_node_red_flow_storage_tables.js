/**
 * Drops Node-RED flow storage (workflow_flows / versions / deployments / dlq).
 * Runtime no longer embeds Node-RED; approval uses approval_* tables.
 *
 * @param { import("knex").Knex } knex
 */
export async function up(knex) {
    await knex.schema.dropTableIfExists('workflow_dlq');
    await knex.schema.dropTableIfExists('workflow_deployments');
    await knex.schema.dropTableIfExists('workflow_flow_versions');
    await knex.schema.dropTableIfExists('workflow_flows');
}

export async function down(knex) {
    await knex.raw(`
      CREATE TABLE IF NOT EXISTS \`workflow_flows\` (
        \`id\` int NOT NULL AUTO_INCREMENT,
        \`name\` varchar(255) NOT NULL,
        \`current_version\` varchar(50) DEFAULT NULL,
        \`created_at\` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
        \`updated_at\` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (\`id\`),
        UNIQUE KEY \`name\` (\`name\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
    await knex.raw(`
      CREATE TABLE IF NOT EXISTS \`workflow_flow_versions\` (
        \`id\` int NOT NULL AUTO_INCREMENT,
        \`flow_id\` int NOT NULL,
        \`version\` varchar(50) NOT NULL,
        \`json\` longtext,
        \`created_by\` varchar(255) DEFAULT NULL,
        \`created_at\` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
        \`hash\` varchar(128) DEFAULT NULL,
        \`diff\` longtext,
        PRIMARY KEY (\`id\`),
        KEY (\`flow_id\`),
        CONSTRAINT \`fk_workflow_flow_versions_flow\`
          FOREIGN KEY (\`flow_id\`) REFERENCES \`workflow_flows\` (\`id\`) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
    await knex.raw(`
      CREATE TABLE IF NOT EXISTS \`workflow_deployments\` (
        \`id\` int NOT NULL AUTO_INCREMENT,
        \`flow_id\` int NOT NULL,
        \`version\` varchar(50) NOT NULL,
        \`env\` varchar(32) DEFAULT NULL,
        \`status\` varchar(32) DEFAULT 'deployed',
        \`operator\` varchar(255) DEFAULT NULL,
        \`timestamp\` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (\`id\`),
        KEY (\`flow_id\`),
        CONSTRAINT \`fk_workflow_deployments_flow\`
          FOREIGN KEY (\`flow_id\`) REFERENCES \`workflow_flows\` (\`id\`) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
    await knex.raw(`
      CREATE TABLE IF NOT EXISTS \`workflow_dlq\` (
        \`id\` int NOT NULL AUTO_INCREMENT,
        \`flow_id\` int DEFAULT NULL,
        \`node_id\` varchar(255) DEFAULT NULL,
        \`payload_json\` longtext,
        \`error_stack\` longtext,
        \`retry_count\` int DEFAULT '0',
        \`status\` varchar(32) DEFAULT 'pending',
        \`created_at\` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
        \`updated_at\` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (\`id\`),
        KEY (\`flow_id\`),
        CONSTRAINT \`fk_workflow_dlq_flow\`
          FOREIGN KEY (\`flow_id\`) REFERENCES \`workflow_flows\` (\`id\`) ON DELETE SET NULL
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
}
