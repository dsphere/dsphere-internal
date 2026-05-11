/**
 * users.id 为 signed INT；审批内核迁移曾使用 unsigned integer，与 users.id 不兼容，无法创建 FK。
 * 将 applicant_user_id / assignee_user_id / actor_user_id 改为与 users.id 一致的 signed INT。
 *
 * 环境可能仅有部分审批表（例如只建了 approval_instances），故对每张表先 hasTable 再 ALTER，避免
 * "Table 'approval_tasks' doesn't exist"。
 *
 * @param { import("knex").Knex } knex
 */
async function dropUserForeignKey(knex, table, column) {
    if (!(await knex.schema.hasTable(table))) return;
    const [rows] = await knex.raw(
        `SELECT CONSTRAINT_NAME AS cname FROM information_schema.KEY_COLUMN_USAGE
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?
         AND REFERENCED_TABLE_NAME IS NOT NULL`,
        [table, column]
    );
    const list = Array.isArray(rows) ? rows : [];
    const name = list[0]?.cname;
    if (name) {
        await knex.raw(`ALTER TABLE \`${table}\` DROP FOREIGN KEY \`${name}\``);
    }
}

export async function up(knex) {
    const hasInstances = await knex.schema.hasTable('approval_instances');
    const hasTasks = await knex.schema.hasTable('approval_tasks');
    const hasActions = await knex.schema.hasTable('approval_task_actions');

    if (!hasInstances && !hasTasks && !hasActions) return;

    await dropUserForeignKey(knex, 'approval_task_actions', 'actor_user_id');
    await dropUserForeignKey(knex, 'approval_tasks', 'assignee_user_id');
    await dropUserForeignKey(knex, 'approval_instances', 'applicant_user_id');

    if (hasInstances) {
        await knex.raw('ALTER TABLE `approval_instances` MODIFY `applicant_user_id` INT NOT NULL');
    }
    if (hasTasks) {
        await knex.raw('ALTER TABLE `approval_tasks` MODIFY `assignee_user_id` INT NULL');
    }
    if (hasActions) {
        await knex.raw('ALTER TABLE `approval_task_actions` MODIFY `actor_user_id` INT NOT NULL');
    }

    if (hasInstances) {
        await knex.schema.alterTable('approval_instances', (table) => {
            table.foreign('applicant_user_id').references('id').inTable('users').onDelete('RESTRICT');
        });
    }
    if (hasTasks) {
        await knex.schema.alterTable('approval_tasks', (table) => {
            table.foreign('assignee_user_id').references('id').inTable('users').onDelete('SET NULL');
        });
    }
    if (hasActions) {
        await knex.schema.alterTable('approval_task_actions', (table) => {
            table.foreign('actor_user_id').references('id').inTable('users').onDelete('RESTRICT');
        });
    }
}

export async function down(knex) {
    const hasInstances = await knex.schema.hasTable('approval_instances');
    const hasTasks = await knex.schema.hasTable('approval_tasks');
    const hasActions = await knex.schema.hasTable('approval_task_actions');

    if (!hasInstances && !hasTasks && !hasActions) return;

    await dropUserForeignKey(knex, 'approval_task_actions', 'actor_user_id');
    await dropUserForeignKey(knex, 'approval_tasks', 'assignee_user_id');
    await dropUserForeignKey(knex, 'approval_instances', 'applicant_user_id');

    if (hasInstances) {
        await knex.raw('ALTER TABLE `approval_instances` MODIFY `applicant_user_id` INT UNSIGNED NOT NULL');
    }
    if (hasTasks) {
        await knex.raw('ALTER TABLE `approval_tasks` MODIFY `assignee_user_id` INT UNSIGNED NULL');
    }
    if (hasActions) {
        await knex.raw('ALTER TABLE `approval_task_actions` MODIFY `actor_user_id` INT UNSIGNED NOT NULL');
    }

    if (hasInstances) {
        await knex.schema.alterTable('approval_instances', (table) => {
            table.foreign('applicant_user_id').references('id').inTable('users').onDelete('RESTRICT');
        });
    }
    if (hasTasks) {
        await knex.schema.alterTable('approval_tasks', (table) => {
            table.foreign('assignee_user_id').references('id').inTable('users').onDelete('SET NULL');
        });
    }
    if (hasActions) {
        await knex.schema.alterTable('approval_task_actions', (table) => {
            table.foreign('actor_user_id').references('id').inTable('users').onDelete('RESTRICT');
        });
    }
}
