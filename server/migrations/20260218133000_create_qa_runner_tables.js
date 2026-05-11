/**
 * Create QA desktop runner tables:
 * - qa_runner_agents
 * - qa_test_runs
 * - qa_test_run_artifacts
 */
export async function up(knex) {
    const hasAgents = await knex.schema.hasTable('qa_runner_agents');
    if (!hasAgents) {
        await knex.schema.createTable('qa_runner_agents', (table) => {
            table.string('id', 36).primary();
            table.string('machine_name', 255).notNullable();
            table.string('os_type', 64).nullable();
            table.string('os_version', 128).nullable();
            table.string('runner_version', 64).nullable();
            table.string('status', 32).notNullable().defaultTo('online');
            table.json('capabilities').nullable();
            table.timestamp('last_heartbeat_at').nullable();
            table.timestamp('created_at').defaultTo(knex.fn.now());
            table.timestamp('updated_at').defaultTo(knex.fn.now());
            table.index(['status'], 'idx_qa_runner_agents_status');
            table.index(['last_heartbeat_at'], 'idx_qa_runner_agents_heartbeat');
        });
    }

    const hasRuns = await knex.schema.hasTable('qa_test_runs');
    if (!hasRuns) {
        await knex.schema.createTable('qa_test_runs', (table) => {
            table.string('id', 36).primary();
            table.string('test_case_id', 36).notNullable();
            table.string('inventory_id', 36).nullable();
            table.string('script_source_type', 16).notNullable().defaultTo('case');
            table.integer('script_step_number').nullable();
            table.string('script_file_path', 1024).nullable();
            table.string('status', 32).notNullable().defaultTo('queued');
            table.text('result_summary').nullable();
            table.string('runner_agent_id', 36).nullable();
            table.integer('created_by').nullable();
            table.timestamp('started_at').nullable();
            table.timestamp('ended_at').nullable();
            table.timestamp('created_at').defaultTo(knex.fn.now());
            table.timestamp('updated_at').defaultTo(knex.fn.now());

            table.index(['status'], 'idx_qa_test_runs_status');
            table.index(['test_case_id'], 'idx_qa_test_runs_test_case_id');
            table.index(['inventory_id'], 'idx_qa_test_runs_inventory_id');
            table.index(['runner_agent_id'], 'idx_qa_test_runs_runner_agent_id');
            table.index(['created_at'], 'idx_qa_test_runs_created_at');
        });
    }

    const hasArtifacts = await knex.schema.hasTable('qa_test_run_artifacts');
    if (!hasArtifacts) {
        await knex.schema.createTable('qa_test_run_artifacts', (table) => {
            table.string('id', 36).primary();
            table.string('run_id', 36).notNullable();
            table.string('artifact_type', 32).notNullable();
            table.string('file_name', 255).notNullable();
            table.string('file_path', 1024).nullable();
            table.string('file_url', 2048).nullable();
            table.bigInteger('size_bytes').nullable();
            table.timestamp('created_at').defaultTo(knex.fn.now());

            table.index(['run_id'], 'idx_qa_test_run_artifacts_run_id');
            table.index(['artifact_type'], 'idx_qa_test_run_artifacts_type');
        });
    }

    try {
        await knex.raw(`
            ALTER TABLE qa_test_runs
            ADD CONSTRAINT fk_qa_test_runs_test_case
            FOREIGN KEY (test_case_id) REFERENCES qa_test_cases(id) ON DELETE CASCADE
        `);
    } catch {}
    try {
        await knex.raw(`
            ALTER TABLE qa_test_runs
            ADD CONSTRAINT fk_qa_test_runs_inventory
            FOREIGN KEY (inventory_id) REFERENCES qa_test_inventories(id) ON DELETE SET NULL
        `);
    } catch {}
    try {
        await knex.raw(`
            ALTER TABLE qa_test_runs
            ADD CONSTRAINT fk_qa_test_runs_runner_agent
            FOREIGN KEY (runner_agent_id) REFERENCES qa_runner_agents(id) ON DELETE SET NULL
        `);
    } catch {}
    try {
        await knex.raw(`
            ALTER TABLE qa_test_run_artifacts
            ADD CONSTRAINT fk_qa_test_run_artifacts_run
            FOREIGN KEY (run_id) REFERENCES qa_test_runs(id) ON DELETE CASCADE
        `);
    } catch {}
}

export async function down(knex) {
    try { await knex.raw('ALTER TABLE qa_test_run_artifacts DROP FOREIGN KEY fk_qa_test_run_artifacts_run'); } catch {}
    try { await knex.raw('ALTER TABLE qa_test_runs DROP FOREIGN KEY fk_qa_test_runs_test_case'); } catch {}
    try { await knex.raw('ALTER TABLE qa_test_runs DROP FOREIGN KEY fk_qa_test_runs_inventory'); } catch {}
    try { await knex.raw('ALTER TABLE qa_test_runs DROP FOREIGN KEY fk_qa_test_runs_runner_agent'); } catch {}

    const hasArtifacts = await knex.schema.hasTable('qa_test_run_artifacts');
    if (hasArtifacts) await knex.schema.dropTable('qa_test_run_artifacts');

    const hasRuns = await knex.schema.hasTable('qa_test_runs');
    if (hasRuns) await knex.schema.dropTable('qa_test_runs');

    const hasAgents = await knex.schema.hasTable('qa_runner_agents');
    if (hasAgents) await knex.schema.dropTable('qa_runner_agents');
}
