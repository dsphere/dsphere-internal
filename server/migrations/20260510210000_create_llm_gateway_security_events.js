/**
 * Migration: Create llm_gateway_security_events table
 * Table was defined in Prisma schema but missing from the running database.
 */
export async function up(knex) {
    await knex.raw(`
        CREATE TABLE IF NOT EXISTS \`llm_gateway_security_events\` (
            \`id\` bigint NOT NULL AUTO_INCREMENT,
            \`tenant_id\` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
            \`request_id\` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
            \`user_id\` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
            \`event_type\` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
            \`severity\` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL,
            \`action_taken\` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL,
            \`pattern_matched\` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
            \`sample_text\` text COLLATE utf8mb4_unicode_ci,
            \`threat_score\` double DEFAULT NULL,
            \`metadata\` json DEFAULT NULL,
            \`created_at\` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (\`id\`),
            KEY \`idx_llm_gateway_security_events_tenant_created\` (\`tenant_id\`, \`created_at\`),
            KEY \`idx_llm_gateway_security_events_tenant_type\` (\`tenant_id\`, \`event_type\`),
            KEY \`idx_llm_gateway_security_events_tenant_severity\` (\`tenant_id\`, \`severity\`)
        ) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;
    `);
}

export async function down(knex) {
    await knex.raw('DROP TABLE IF EXISTS `llm_gateway_security_events`');
}
