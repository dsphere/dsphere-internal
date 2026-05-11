/**
 * Migration: Create feishu_auto_reply_rules table
 * Date: 2026-03-08
 * Description:
 * - Add feishu_auto_reply_rules table for configurable auto-reply rules.
 * - Support multiple match types: exact, contains, regex.
 * - Support multiple reply types: text, card, template.
 * - Rules have priority and can be enabled/disabled.
 */

export const up = async function (knex) {
    const hasTable = await knex.schema.hasTable('feishu_auto_reply_rules');
    if (!hasTable) {
        await knex.schema.createTable('feishu_auto_reply_rules', (table) => {
            table.increments('id').primary();
            table.string('name', 100).notNullable().comment('规则名称');
            table.text('description').comment('规则描述');
            table.json('keywords').notNullable().comment('触发关键字列表，JSON数组格式');
            table.enum('match_type', ['exact', 'contains', 'regex']).defaultTo('contains').comment('匹配类型');
            table.enum('reply_type', ['text', 'card', 'template']).notNullable().comment('回复类型');
            table.text('reply_content').comment('回复内容，text时为文本，card时为JSON');
            table.string('template_id', 50).comment('模板ID，reply_type=template时使用');
            table.json('template_vars').comment('模板变量映射，JSON对象格式');
            table.boolean('enabled').defaultTo(true).comment('是否启用');
            table.integer('priority').defaultTo(100).comment('优先级，数值越大优先级越高');
            table.timestamp('created_at').defaultTo(knex.fn.now());
            table.timestamp('updated_at').defaultTo(knex.fn.now());
            table.integer('created_by').comment('创建人ID');
            table.integer('updated_by').comment('更新人ID');

            // 索引
            table.index(['enabled', 'priority'], 'idx_feishu_reply_rules_enabled_priority');
            table.index(['match_type'], 'idx_feishu_reply_rules_match_type');

            // 外键
            table.foreign('created_by').references('id').inTable('users').onDelete('SET NULL');
            table.foreign('updated_by').references('id').inTable('users').onDelete('SET NULL');
        });

        // 插入默认规则
        await knex('feishu_auto_reply_rules').insert([
            {
                name: '帮助回复',
                description: '当用户发送帮助相关关键字时，返回帮助信息',
                keywords: JSON.stringify(['help', '帮助', '?', '？']),
                match_type: 'exact',
                reply_type: 'text',
                reply_content: `🤖 工单机器人可用命令：

📋 基础命令:
• help / 帮助 - 显示此帮助信息
• 状态 / status - 查看当前工单状态

✅ 快捷操作:
• 已解决 / 解决了 / 完成 - 标记工单为已解决

💡 提示:
• 直接在群内发送关键字即可触发
• 卡片按钮可快速认领工单

更多功能正在开发中！`,
                enabled: true,
                priority: 100
            },
            {
                name: '问候回复',
                description: '当用户发送问候时，返回友好回复',
                keywords: JSON.stringify(['你好', '您好', 'hi', 'hello', 'Hi', 'Hello']),
                match_type: 'exact',
                reply_type: 'text',
                reply_content: '您好！👋 我是工单机器人，有什么可以帮助您的吗？\n\n发送"帮助"查看可用命令。',
                enabled: true,
                priority: 90
            },
            {
                name: '状态查询回复',
                description: '当用户查询工单状态时，返回状态信息',
                keywords: JSON.stringify(['状态', 'status', '进度', '处理情况']),
                match_type: 'contains',
                reply_type: 'text',
                reply_content: '📌 工单状态查询\n\n如需查看当前工单状态，请点击卡片中的"查看详情"按钮，或访问工单系统查看完整信息。',
                enabled: true,
                priority: 80
            }
        ]);
    }
};

export const down = async function (knex) {
    await knex.schema.dropTableIfExists('feishu_auto_reply_rules');
};
