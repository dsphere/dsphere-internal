/**
 * Migration: Create llm_gateway_dlp_logs table
 * Table was defined in init_v5.sql but missing from the running database.
 */
export async function up(knex) {
    await knex.raw(`
        CREATE TABLE IF NOT EXISTS \`llm_gateway_dlp_logs\` (
            \`id\` bigint NOT NULL AUTO_INCREMENT,
            \`tenant_id\` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
            \`request_id\` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
            \`user_id\` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
            \`policy_id\` int unsigned DEFAULT NULL,
            \`detector_type\` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
            \`action_taken\` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL,
            \`findings_count\` int DEFAULT 0,
            \`sample_masked\` text COLLATE utf8mb4_unicode_ci,
            \`created_at\` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (\`id\`),
            KEY \`idx_llm_gateway_dlp_logs_tenant_id\` (\`tenant_id\`),
            KEY \`idx_llm_gateway_dlp_logs_tenant_created\` (\`tenant_id\`, \`created_at\`),
            KEY \`idx_llm_gateway_dlp_logs_request_id\` (\`request_id\`),
            KEY \`idx_llm_gateway_dlp_logs_policy_id\` (\`policy_id\`),
            KEY \`idx_llm_gateway_dlp_logs_created_at\` (\`created_at\`),
            KEY \`idx_llm_gateway_dlp_logs_detector_type\` (\`detector_type\`)
        ) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;
    `);
}

export async function down(knex) {
    await knex.raw('DROP TABLE IF EXISTS `llm_gateway_dlp_logs`');
}
