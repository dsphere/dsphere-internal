/**
 * Remove BPM workflow/runtime tables. Human-task approvals use approval_center + approval_* only.
 *
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
export async function up(knex) {
    await knex.schema.dropTableIfExists('bpm_instance_logs');
    await knex.schema.dropTableIfExists('bpm_instance_tasks');
    await knex.schema.dropTableIfExists('bpm_instances');
    await knex.schema.dropTableIfExists('bpm_workflow_bindings');
    await knex.schema.dropTableIfExists('bpm_workflow_edges');
    await knex.schema.dropTableIfExists('bpm_workflow_nodes');
    await knex.schema.dropTableIfExists('bpm_workflow_definitions');
}

/**
 * Emergency rollback: recreate empty BPM schema (matches init_v5 prior to removal).
 *
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
export async function down(knex) {
    const engine = 'ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci';

    await knex.raw(`
CREATE TABLE \`bpm_workflow_definitions\` (
  \`id\` int unsigned NOT NULL AUTO_INCREMENT,
  \`module_key\` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  \`name\` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  \`version\` int NOT NULL DEFAULT '1',
  \`status\` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'Draft',
  \`trigger_config\` json DEFAULT NULL,
  \`graph_layout\` json DEFAULT NULL,
  \`created_by\` int DEFAULT NULL,
  \`created_by_name\` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  \`created_at\` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  \`updated_at\` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uniq_bpm_workflow_module_version\` (\`module_key\`,\`version\`),
  KEY \`idx_bpm_workflow_module_status\` (\`module_key\`,\`status\`)
) ${engine}`);

    await knex.raw(`
CREATE TABLE \`bpm_workflow_nodes\` (
  \`id\` int unsigned NOT NULL AUTO_INCREMENT,
  \`workflow_definition_id\` int unsigned NOT NULL,
  \`node_key\` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  \`node_type\` varchar(30) COLLATE utf8mb4_unicode_ci NOT NULL,
  \`name\` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  \`node_config\` json DEFAULT NULL,
  \`position_x\` int DEFAULT NULL,
  \`position_y\` int DEFAULT NULL,
  \`created_at\` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  \`updated_at\` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uniq_bpm_node_key\` (\`workflow_definition_id\`,\`node_key\`),
  KEY \`idx_bpm_nodes_definition\` (\`workflow_definition_id\`),
  KEY \`idx_bpm_nodes_type\` (\`node_type\`),
  CONSTRAINT \`bpm_workflow_nodes_ibfk_1\` FOREIGN KEY (\`workflow_definition_id\`) REFERENCES \`bpm_workflow_definitions\` (\`id\`) ON DELETE CASCADE
) ${engine}`);

    await knex.raw(`
CREATE TABLE \`bpm_workflow_edges\` (
  \`id\` int unsigned NOT NULL AUTO_INCREMENT,
  \`workflow_definition_id\` int unsigned NOT NULL,
  \`source_node_key\` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  \`target_node_key\` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  \`condition_expression\` text COLLATE utf8mb4_unicode_ci,
  \`priority\` int DEFAULT '0',
  \`created_at\` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  \`updated_at\` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`),
  KEY \`idx_bpm_edges_definition\` (\`workflow_definition_id\`),
  KEY \`idx_bpm_edges_source\` (\`workflow_definition_id\`,\`source_node_key\`),
  CONSTRAINT \`bpm_workflow_edges_ibfk_1\` FOREIGN KEY (\`workflow_definition_id\`) REFERENCES \`bpm_workflow_definitions\` (\`id\`) ON DELETE CASCADE
) ${engine}`);

    await knex.raw(`
CREATE TABLE \`bpm_workflow_bindings\` (
  \`id\` int unsigned NOT NULL AUTO_INCREMENT,
  \`module_key\` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  \`scope_type\` varchar(30) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'Global',
  \`scope_value\` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  \`workflow_definition_id\` int unsigned NOT NULL,
  \`is_active\` tinyint(1) NOT NULL DEFAULT '1',
  \`created_by\` int DEFAULT NULL,
  \`created_by_name\` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  \`created_at\` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  \`updated_at\` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`),
  KEY \`idx_bpm_bindings_module_active\` (\`module_key\`,\`is_active\`),
  KEY \`idx_bpm_bindings_scope\` (\`scope_type\`,\`scope_value\`),
  KEY \`idx_bpm_bindings_definition\` (\`workflow_definition_id\`),
  CONSTRAINT \`bpm_workflow_bindings_ibfk_1\` FOREIGN KEY (\`workflow_definition_id\`) REFERENCES \`bpm_workflow_definitions\` (\`id\`) ON DELETE CASCADE
) ${engine}`);

    await knex.raw(`
CREATE TABLE \`bpm_instances\` (
  \`id\` int unsigned NOT NULL AUTO_INCREMENT,
  \`workflow_definition_id\` int unsigned NOT NULL,
  \`module_key\` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  \`entity_type\` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  \`entity_id\` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  \`status\` varchar(30) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'Running',
  \`current_node_key\` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  \`context_payload\` json DEFAULT NULL,
  \`started_by\` int DEFAULT NULL,
  \`started_by_name\` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  \`started_at\` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  \`completed_at\` timestamp NULL DEFAULT NULL,
  \`updated_at\` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`),
  KEY \`idx_bpm_instances_entity\` (\`module_key\`,\`entity_type\`,\`entity_id\`),
  KEY \`idx_bpm_instances_status\` (\`status\`),
  KEY \`idx_bpm_instances_definition\` (\`workflow_definition_id\`),
  CONSTRAINT \`bpm_instances_ibfk_1\` FOREIGN KEY (\`workflow_definition_id\`) REFERENCES \`bpm_workflow_definitions\` (\`id\`) ON DELETE NO ACTION
) ${engine}`);

    await knex.raw(`
CREATE TABLE \`bpm_instance_tasks\` (
  \`id\` int unsigned NOT NULL AUTO_INCREMENT,
  \`instance_id\` int unsigned NOT NULL,
  \`node_key\` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  \`step_name\` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  \`approver_id\` int DEFAULT NULL,
  \`approver_role\` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  \`status\` varchar(30) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'Pending',
  \`comments\` text COLLATE utf8mb4_unicode_ci,
  \`acted_at\` timestamp NULL DEFAULT NULL,
  \`created_at\` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  \`updated_at\` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`),
  KEY \`idx_bpm_tasks_instance\` (\`instance_id\`),
  KEY \`idx_bpm_tasks_approver_status\` (\`approver_id\`,\`status\`),
  KEY \`idx_bpm_tasks_role_status\` (\`approver_role\`,\`status\`),
  CONSTRAINT \`bpm_instance_tasks_ibfk_1\` FOREIGN KEY (\`instance_id\`) REFERENCES \`bpm_instances\` (\`id\`) ON DELETE CASCADE
) ${engine}`);

    await knex.raw(`
CREATE TABLE \`bpm_instance_logs\` (
  \`id\` int unsigned NOT NULL AUTO_INCREMENT,
  \`instance_id\` int unsigned NOT NULL,
  \`task_id\` int unsigned DEFAULT NULL,
  \`action\` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
  \`from_node_key\` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  \`to_node_key\` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  \`actor_id\` int DEFAULT NULL,
  \`actor_name\` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  \`note\` text COLLATE utf8mb4_unicode_ci,
  \`payload\` json DEFAULT NULL,
  \`created_at\` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`),
  KEY \`idx_bpm_logs_instance\` (\`instance_id\`),
  KEY \`idx_bpm_logs_action\` (\`action\`),
  KEY \`task_id\` (\`task_id\`),
  CONSTRAINT \`bpm_instance_logs_ibfk_1\` FOREIGN KEY (\`instance_id\`) REFERENCES \`bpm_instances\` (\`id\`) ON DELETE CASCADE,
  CONSTRAINT \`bpm_instance_logs_ibfk_2\` FOREIGN KEY (\`task_id\`) REFERENCES \`bpm_instance_tasks\` (\`id\`) ON DELETE SET NULL
) ${engine}`);
}
