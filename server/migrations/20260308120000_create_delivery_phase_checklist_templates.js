/**
 * Migration: create delivery phase checklist templates
 * Why: allow admins to manage reusable checklist items by delivery stage.
 */
export const up = async function (knex) {
    const hasTable = await knex.schema.hasTable('project_delivery_phase_checklist_templates');
    if (hasTable) return;

    await knex.schema.createTable('project_delivery_phase_checklist_templates', function (table) {
        table.increments('id').primary();
        table.string('stage', 20).notNullable();
        table.integer('sort_order').notNullable().defaultTo(0);
        table.string('title', 512).notNullable();
        table.boolean('is_required').notNullable().defaultTo(true);
        table.timestamp('created_at').defaultTo(knex.fn.now());
        table.timestamp('updated_at').defaultTo(knex.fn.now());

        table.index(['stage', 'sort_order'], 'idx_delivery_phase_templates_stage_order');
    });

    await knex('project_delivery_phase_checklist_templates').insert([
        { stage: 'pre_poc', sort_order: 0, title: '有客户确认的使用场景，以及需求描述', is_required: true },
        { stage: 'pre_poc', sort_order: 1, title: '已告知交付过程有需要客户配合的多次功能验收流程', is_required: true },
        { stage: 'poc', sort_order: 0, title: '生成最终的功能清单，并让客户确认', is_required: true },
        { stage: 'poc', sort_order: 1, title: '安全能力沟通确认，并让客户确认', is_required: true },
        { stage: 'poc', sort_order: 2, title: '若有安全网关：是否启用 HTTPS 证书；若不启用，对应风险说明', is_required: true },
        { stage: 'poc', sort_order: 3, title: '是否开启 SSL Pinning；若不启用，对应风险说明', is_required: true },
        { stage: 'poc', sort_order: 4, title: '客户验收报告：认为当前环境的能力可作为本次完整交付', is_required: true },
        { stage: 'pre_prod', sort_order: 0, title: '预上线环境与交付范围已获客户确认', is_required: true },
        { stage: 'pre_prod', sort_order: 1, title: '已具备使用预上线 License 进行正式部署的条件', is_required: true }
    ]);
};

export const down = async function (knex) {
    await knex.schema.dropTableIfExists('project_delivery_phase_checklist_templates');
};
