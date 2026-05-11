/**
 * Legacy workflow runtime (workflow_instances / workflow_tasks / workflow_events) is replaced by
 * approval_instances / approval_tasks / approval_task_actions.
 * Leave step rows moved from leave_request_approvals into the approval kernel.
 *
 * @param { import("knex").Knex } knex
 */
export async function up(knex) {
    await knex.schema.dropTableIfExists('workflow_events');
    await knex.schema.dropTableIfExists('workflow_tasks');
    await knex.schema.dropTableIfExists('workflow_instances');
    await knex.schema.dropTableIfExists('leave_request_approvals');
}

export async function down(knex) {
    await knex.schema.createTable('leave_request_approvals', function (table) {
        table.string('id', 36).primary();
        table.string('request_id', 36).notNullable();
        table.integer('approver_id').nullable();
        table.string('approver_role', 50).nullable();
        table.integer('step_order').notNullable();
        table.enu('status', ['PENDING', 'APPROVED', 'REJECTED']).defaultTo('PENDING');
        table.text('comments').nullable();
        table.datetime('acted_at').nullable();
        table.datetime('created_at').defaultTo(knex.fn.now());
        table.datetime('updated_at').defaultTo(knex.fn.now());

        table.index('request_id');
        table.index('approver_id');
        table.index('status');

        table.foreign('request_id').references('id').inTable('leave_requests').onDelete('CASCADE');
        table.foreign('approver_id').references('id').inTable('users').onDelete('SET NULL');
    });

    await knex.raw(`
      CREATE TABLE \`workflow_instances\` (
        \`instance_id\` varchar(64) NOT NULL,
        \`flow_id\` varchar(64) DEFAULT NULL,
        \`flow_version\` varchar(50) DEFAULT NULL,
        \`title\` varchar(255) DEFAULT NULL,
        \`summary\` text,
        \`status\` varchar(32) DEFAULT 'RUNNING',
        \`priority\` varchar(16) DEFAULT 'NORMAL',
        \`tags_json\` json DEFAULT NULL,
        \`applicant_json\` json DEFAULT NULL,
        \`entity_json\` json DEFAULT NULL,
        \`current_stage_json\` json DEFAULT NULL,
        \`current_approvers_json\` json DEFAULT NULL,
        \`variables_json\` json DEFAULT NULL,
        \`due_at\` timestamp NULL DEFAULT NULL,
        \`created_at\` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
        \`updated_at\` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (\`instance_id\`),
        KEY (\`flow_id\`),
        KEY (\`status\`),
        KEY (\`updated_at\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
    await knex.raw(`
      CREATE TABLE \`workflow_tasks\` (
        \`task_id\` varchar(64) NOT NULL,
        \`instance_id\` varchar(64) NOT NULL,
        \`task_type\` varchar(32) DEFAULT 'APPROVAL',
        \`title\` varchar(255) DEFAULT NULL,
        \`status\` varchar(32) DEFAULT 'PENDING',
        \`assignee_id\` varchar(50) DEFAULT NULL,
        \`candidate_users_json\` json DEFAULT NULL,
        \`candidate_roles_json\` json DEFAULT NULL,
        \`actions_json\` json DEFAULT NULL,
        \`ui_hints_json\` json DEFAULT NULL,
        \`due_at\` timestamp NULL DEFAULT NULL,
        \`created_at\` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
        \`updated_at\` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (\`task_id\`),
        KEY (\`instance_id\`),
        KEY (\`status\`),
        KEY (\`assignee_id\`),
        KEY (\`updated_at\`),
        CONSTRAINT \`fk_workflow_tasks_instance\`
          FOREIGN KEY (\`instance_id\`) REFERENCES \`workflow_instances\`(\`instance_id\`) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
    await knex.raw(`
      CREATE TABLE \`workflow_events\` (
        \`event_id\` varchar(64) NOT NULL,
        \`instance_id\` varchar(64) NOT NULL,
        \`at\` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
        \`actor_json\` json DEFAULT NULL,
        \`event_type\` varchar(32) DEFAULT NULL,
        \`from_json\` json DEFAULT NULL,
        \`to_json\` json DEFAULT NULL,
        \`comment\` text,
        \`attachments_json\` json DEFAULT NULL,
        \`metadata_json\` json DEFAULT NULL,
        PRIMARY KEY (\`event_id\`),
        KEY (\`instance_id\`),
        KEY (\`at\`),
        CONSTRAINT \`fk_workflow_events_instance\`
          FOREIGN KEY (\`instance_id\`) REFERENCES \`workflow_instances\`(\`instance_id\`) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
}
