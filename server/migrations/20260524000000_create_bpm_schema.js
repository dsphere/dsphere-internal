/**
 * Migration: Create BPM (Business Process Management) schema for sophisticated approval workflows.
 * 
 * New tables:
 * - bpm_definitions: Graph-based workflow definitions (replaces linear steps_json)
 * - bpm_definition_versions: Version history with deployment tracking
 * - bpm_instance_tokens: Token state for graph execution (parallel branches, joins)
 * - bpm_instance_events: Audit log for all instance state changes
 * - bpm_timers: Scheduled timers for SLA/escalation
 * 
 * Updated:
 * - approval_instances: Add definition_version_id for version pinning
 */

export const up = async function (knex) {
    // 1. Create bpm_definitions table (stores the actual graph structure)
    const hasBpmDefs = await knex.schema.hasTable('bpm_definitions');
    if (!hasBpmDefs) {
        await knex.schema.createTable('bpm_definitions', (table) => {
            table.string('id', 36).primary().comment('UUID');
            table.string('tenant_id', 36).notNullable().comment('Tenant scope');
            table.string('flow_key', 64).notNullable().comment('Unique flow identifier (e.g., leave, expense)');
            table.string('name', 255).notNullable().comment('Display name');
            table.text('description').nullable().comment('Flow description');
            table.json('graph_json').notNullable().comment('BPM graph: { nodes: [...], edges: [...] }');
            table.json('metadata').nullable().comment('Additional metadata');
            table.boolean('is_template').defaultTo(false).comment('Whether this is a reusable template');
            table.integer('created_by_user_id').nullable();
            table.datetime('created_at').defaultTo(knex.fn.now());
            table.datetime('updated_at').defaultTo(knex.fn.now());

            table.index(['tenant_id', 'flow_key'], 'idx_bpm_definitions_tenant_flow_key');
            table.index(['tenant_id', 'is_template'], 'idx_bpm_definitions_tenant_template');
            table
                .foreign('created_by_user_id')
                .references('id')
                .inTable('users')
                .onDelete('SET NULL');
        });
    }

    // 2. Create bpm_definition_versions table (immutable versions for deployment)
    const hasBpmVersions = await knex.schema.hasTable('bpm_definition_versions');
    if (!hasBpmVersions) {
        await knex.schema.createTable('bpm_definition_versions', (table) => {
            table.string('id', 36).primary().comment('UUID');
            table.string('tenant_id', 36).notNullable();
            table.string('definition_id', 36).notNullable();
            table.integer('version').notNullable().comment('Monotonic version number');
            table.json('graph_json').notNullable().comment('Immutable snapshot of graph at this version');
            table.json('validation_result').nullable().comment('Validation errors/warnings at publish time');
            table
                .enum('status', ['DRAFT', 'PUBLISHED', 'DEPRECATED', 'ARCHIVED'])
                .defaultTo('DRAFT')
                .comment('Version lifecycle status');
            table.boolean('is_active').defaultTo(false).comment('Whether this is the currently active version');
            table.integer('published_by_user_id').nullable();
            table.datetime('published_at').nullable();
            table.datetime('deprecated_at').nullable();
            table.datetime('created_at').defaultTo(knex.fn.now());

            table.unique(['definition_id', 'version'], { indexName: 'uq_bpm_def_versions_def_version' });
            table.index(['tenant_id', 'definition_id', 'is_active'], 'idx_bpm_def_versions_active');
            table.index(['tenant_id', 'status'], 'idx_bpm_def_versions_status');
            table
                .foreign('definition_id')
                .references('id')
                .inTable('bpm_definitions')
                .onDelete('CASCADE');
            table
                .foreign('published_by_user_id')
                .references('id')
                .inTable('users')
                .onDelete('SET NULL');
        });
    }

    // 3. Create bpm_instance_tokens table (for graph execution state)
    const hasBpmTokens = await knex.schema.hasTable('bpm_instance_tokens');
    if (!hasBpmTokens) {
        await knex.schema.createTable('bpm_instance_tokens', (table) => {
            table.string('id', 36).primary().comment('UUID');
            table.string('tenant_id', 36).notNullable();
            table.string('instance_id', 36).notNullable().comment('approval_instances.id');
            table.string('node_id', 64).notNullable().comment('Current node ID in the graph');
            table.string('parent_token_id', 36).nullable().comment('Parent token for nested/parallel flows');
            table
                .enum('state', ['ACTIVE', 'WAITING', 'CONSUMED', 'TERMINATED'])
                .defaultTo('ACTIVE');
            table.json('context').nullable().comment('Token-specific execution context');
            table.datetime('entered_at').defaultTo(knex.fn.now()).comment('When token entered this node');
            table.datetime('exited_at').nullable().comment('When token left this node');
            table.datetime('created_at').defaultTo(knex.fn.now());
            table.datetime('updated_at').defaultTo(knex.fn.now());

            table.index(['instance_id', 'state'], 'idx_bpm_tokens_instance_state');
            table.index(['tenant_id', 'node_id'], 'idx_bpm_tokens_tenant_node');
            table
                .foreign('instance_id')
                .references('id')
                .inTable('approval_instances')
                .onDelete('CASCADE');
            table
                .foreign('parent_token_id')
                .references('id')
                .inTable('bpm_instance_tokens')
                .onDelete('SET NULL');
        });
    }

    // 4. Create bpm_instance_events table (audit log)
    const hasBpmEvents = await knex.schema.hasTable('bpm_instance_events');
    if (!hasBpmEvents) {
        await knex.schema.createTable('bpm_instance_events', (table) => {
            table.string('id', 36).primary().comment('UUID');
            table.string('tenant_id', 36).notNullable();
            table.string('instance_id', 36).notNullable();
            table.string('token_id', 36).nullable().comment('Associated token if applicable');
            table.string('task_id', 36).nullable().comment('Associated task if applicable');
            table
                .enum('event_type', [
                    'INSTANCE_CREATED',
                    'INSTANCE_STARTED',
                    'INSTANCE_COMPLETED',
                    'INSTANCE_CANCELLED',
                    'INSTANCE_SUSPENDED',
                    'INSTANCE_RESUMED',
                    'TOKEN_CREATED',
                    'TOKEN_MOVED',
                    'TOKEN_CONSUMED',
                    'TOKEN_TERMINATED',
                    'TASK_CREATED',
                    'TASK_ASSIGNED',
                    'TASK_DELEGATED',
                    'TASK_COMPLETED',
                    'TASK_REJECTED',
                    'TASK_SKIPPED',
                    'TASK_EXPIRED',
                    'GATEWAY_EVALUATED',
                    'TIMER_SCHEDULED',
                    'TIMER_FIRED',
                    'ESCALATION_TRIGGERED',
                    'CONDITION_EVALUATED',
                    'ERROR_OCCURRED'
                ])
                .notNullable();
            table.string('from_node_id', 64).nullable();
            table.string('to_node_id', 64).nullable();
            table.integer('actor_user_id').nullable();
            table.json('payload').nullable().comment('Event-specific data');
            table.datetime('created_at').defaultTo(knex.fn.now());

            table.index(['instance_id', 'created_at'], 'idx_bpm_events_instance_time');
            table.index(['tenant_id', 'event_type', 'created_at'], 'idx_bpm_events_tenant_type');
            table.index(['task_id'], 'idx_bpm_events_task');
            table
                .foreign('instance_id')
                .references('id')
                .inTable('approval_instances')
                .onDelete('CASCADE');
        });
    }

    // 5. Create bpm_timers table (for scheduled events)
    const hasBpmTimers = await knex.schema.hasTable('bpm_timers');
    if (!hasBpmTimers) {
        await knex.schema.createTable('bpm_timers', (table) => {
            table.string('id', 36).primary().comment('UUID');
            table.string('tenant_id', 36).notNullable();
            table.string('instance_id', 36).notNullable();
            table.string('token_id', 36).nullable();
            table.string('task_id', 36).nullable();
            table.string('node_id', 64).notNullable().comment('Node that owns this timer');
            table
                .enum('timer_type', ['DURATION', 'DATE', 'CYCLE', 'SLA', 'ESCALATION'])
                .notNullable();
            table.datetime('due_at').notNullable().comment('When timer should fire');
            table.integer('cycle_count').defaultTo(0).comment('Current cycle iteration for repeating timers');
            table.integer('max_cycles').nullable().comment('Max cycles for repeating timers');
            table
                .enum('status', ['PENDING', 'FIRED', 'CANCELLED'])
                .defaultTo('PENDING');
            table.json('action_config').nullable().comment('What to do when timer fires');
            table.datetime('fired_at').nullable();
            table.datetime('created_at').defaultTo(knex.fn.now());

            table.index(['status', 'due_at'], 'idx_bpm_timers_pending_due');
            table.index(['tenant_id', 'instance_id'], 'idx_bpm_timers_tenant_instance');
            table
                .foreign('instance_id')
                .references('id')
                .inTable('approval_instances')
                .onDelete('CASCADE');
        });
    }

    // 6. Add definition_version_id to approval_instances for version pinning
    const hasDefVersionCol = await knex.schema.hasColumn('approval_instances', 'definition_version_id');
    if (!hasDefVersionCol) {
        await knex.schema.alterTable('approval_instances', (table) => {
            table
                .string('definition_version_id', 36)
                .nullable()
                .after('current_step_no')
                .comment('Pinned BPM definition version for this instance');
            table.index(['definition_version_id'], 'idx_approval_instances_def_version');
        });
    }

    // 7. Add graph_context to approval_instances for runtime state
    const hasGraphContext = await knex.schema.hasColumn('approval_instances', 'graph_context');
    if (!hasGraphContext) {
        await knex.schema.alterTable('approval_instances', (table) => {
            table
                .json('graph_context')
                .nullable()
                .after('definition_version_id')
                .comment('Runtime graph execution context');
        });
    }
};

export const down = async function (knex) {
    // Remove columns from approval_instances
    const hasGraphContext = await knex.schema.hasColumn('approval_instances', 'graph_context');
    if (hasGraphContext) {
        await knex.schema.alterTable('approval_instances', (table) => {
            table.dropColumn('graph_context');
        });
    }

    const hasDefVersionCol = await knex.schema.hasColumn('approval_instances', 'definition_version_id');
    if (hasDefVersionCol) {
        await knex.schema.alterTable('approval_instances', (table) => {
            table.dropIndex(['definition_version_id'], 'idx_approval_instances_def_version');
            table.dropColumn('definition_version_id');
        });
    }

    // Drop tables in reverse order of dependencies
    await knex.schema.dropTableIfExists('bpm_timers');
    await knex.schema.dropTableIfExists('bpm_instance_events');
    await knex.schema.dropTableIfExists('bpm_instance_tokens');
    await knex.schema.dropTableIfExists('bpm_definition_versions');
    await knex.schema.dropTableIfExists('bpm_definitions');
};
