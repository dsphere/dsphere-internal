/**
 * Migration: Convert legacy approval_flow_definitions to BPM format
 * 
 * This migration:
 * 1. Reads all active approval_flow_definitions with steps_json
 * 2. Converts each to BPM graph format using bpmLegacyMigration utilities
 * 3. Creates corresponding bpm_definitions and bpm_definition_versions records
 * 4. Links them for the cutover
 * 
 * This is a one-time migration for the big-bang BPM upgrade.
 */

import { randomUUID } from 'crypto';

const BPM_NODE_TYPES = {
    START: 'start',
    END: 'end',
    USER_TASK: 'user_task',
    ROLE_TASK: 'role_task',
    SUPERVISOR_TASK: 'supervisor_task'
};

/**
 * Convert legacy step to BPM node
 */
function legacyStepToNode(step, index) {
    const baseX = 200 + (index * 150);
    const baseY = 200;
    
    if (step.kind === 'supervisor_chain') {
        return {
            id: `step-${index}`,
            type: BPM_NODE_TYPES.SUPERVISOR_TASK,
            label: `Supervisor Chain`,
            config: {
                maxDepth: step.maxDepth || 10,
                skipSelf: true,
                taskName: 'Supervisor Approval',
                allowedActions: ['APPROVE', 'REJECT', 'RETURN', 'COMMENT']
            },
            position: { x: baseX, y: baseY }
        };
    }
    
    if (step.kind === 'role') {
        return {
            id: `step-${index}`,
            type: BPM_NODE_TYPES.ROLE_TASK,
            label: `Role: ${step.roleKey || 'unknown'}`,
            config: {
                assigneeRole: step.roleKey,
                taskName: `${step.roleKey} Approval`,
                allowedActions: ['APPROVE', 'REJECT', 'RETURN', 'COMMENT']
            },
            position: { x: baseX, y: baseY }
        };
    }
    
    if (step.kind === 'fixed_user') {
        return {
            id: `step-${index}`,
            type: BPM_NODE_TYPES.USER_TASK,
            label: `User: ${step.userId}`,
            config: {
                assigneeUserId: step.userId,
                taskName: 'User Approval',
                allowedActions: ['APPROVE', 'REJECT', 'RETURN', 'COMMENT']
            },
            position: { x: baseX, y: baseY }
        };
    }
    
    // Legacy flat format
    if (step.approver_id != null) {
        return {
            id: `step-${index}`,
            type: BPM_NODE_TYPES.USER_TASK,
            label: `Approver ${step.approver_id}`,
            config: {
                assigneeUserId: step.approver_id,
                taskName: 'Approval',
                allowedActions: ['APPROVE', 'REJECT', 'RETURN', 'COMMENT']
            },
            position: { x: baseX, y: baseY }
        };
    }
    
    if (step.approver_role != null) {
        return {
            id: `step-${index}`,
            type: BPM_NODE_TYPES.ROLE_TASK,
            label: `Role: ${step.approver_role}`,
            config: {
                assigneeRole: step.approver_role,
                taskName: `${step.approver_role} Approval`,
                allowedActions: ['APPROVE', 'REJECT', 'RETURN', 'COMMENT']
            },
            position: { x: baseX, y: baseY }
        };
    }
    
    return null;
}

/**
 * Convert legacy steps_json to BPM graph
 */
function convertLegacyToBpm(flowKey, stepsJson, _options = {}) {
    let steps;
    try {
        steps = typeof stepsJson === 'string' ? JSON.parse(stepsJson) : stepsJson;
    } catch {
        return { graph: null, warnings: ['Failed to parse steps_json'] };
    }
    
    if (!Array.isArray(steps)) {
        return { graph: null, warnings: ['steps_json is not an array'] };
    }
    
    const warnings = [];
    
    // Convert steps to task nodes
    const taskNodes = [];
    for (let i = 0; i < steps.length; i++) {
        const step = steps[i];
        if (!step || typeof step !== 'object') {
            warnings.push(`Step ${i}: invalid object, skipping`);
            continue;
        }
        const node = legacyStepToNode(step, i);
        if (node) {
            taskNodes.push(node);
        } else {
            warnings.push(`Step ${i}: unknown format, skipping`);
        }
    }
    
    if (taskNodes.length === 0) {
        // Create minimal valid graph
        return {
            graph: {
                nodes: [
                    { id: 'start', type: 'start', label: 'Start', position: { x: 100, y: 200 } },
                    { id: 'end', type: 'end', label: 'End', config: { resultStatus: 'APPROVED' }, position: { x: 300, y: 200 } }
                ],
                edges: [
                    { id: 'start-to-end', sourceNodeId: 'start', targetNodeId: 'end', type: 'sequence' }
                ]
            },
            warnings: ['No valid steps - created minimal graph']
        };
    }
    
    // Build complete graph
    const nodes = [
        { id: 'start', type: 'start', label: 'Start', position: { x: 50, y: 200 } },
        ...taskNodes,
        { id: 'end-approved', type: 'end', label: 'Approved', config: { resultStatus: 'APPROVED' }, position: { x: 200 + (taskNodes.length * 150), y: 200 } }
    ];
    
    const edges = [
        { id: 'start-to-step-0', sourceNodeId: 'start', targetNodeId: taskNodes[0].id, type: 'sequence' }
    ];
    
    for (let i = 0; i < taskNodes.length - 1; i++) {
        edges.push({
            id: `step-${i}-to-step-${i + 1}`,
            sourceNodeId: taskNodes[i].id,
            targetNodeId: taskNodes[i + 1].id,
            type: 'sequence'
        });
    }
    
    edges.push({
        id: `step-${taskNodes.length - 1}-to-end`,
        sourceNodeId: taskNodes[taskNodes.length - 1].id,
        targetNodeId: 'end-approved',
        type: 'sequence'
    });
    
    return { graph: { nodes, edges }, warnings };
}

export const up = async function (knex) {
    // Check if BPM tables exist
    const hasBpmDefs = await knex.schema.hasTable('bpm_definitions');
    if (!hasBpmDefs) {
        console.log('BPM tables not found - skipping migration');
        return;
    }

    // Recreate legacy table if it was already dropped (migration ordering issue)
    const hasLegacyTable = await knex.schema.hasTable('approval_flow_definitions');
    if (!hasLegacyTable) {
        console.log('approval_flow_definitions table not found, recreating...');
        await knex.schema.createTable('approval_flow_definitions', function (table) {
            table.increments('id').primary();
            table.string('flow_key', 64).notNullable();
            table.integer('version').notNullable().defaultTo(1);
            table.json('steps_json').notNullable();
            table.boolean('is_active').notNullable().defaultTo(true);
            table.string('tenant_id', 64).nullable().defaultTo('default');
            table.datetime('created_at').defaultTo(knex.fn.now());
            table.datetime('updated_at').defaultTo(knex.fn.now());
            table.integer('published_by_user_id').unsigned().nullable();
            table.unique(['flow_key', 'version'], 'uq_approval_flow_definitions_key_version');
            table.index(['flow_key', 'is_active'], 'idx_approval_flow_definitions_key_active');
        });

        // Seed leave flow
        await knex('approval_flow_definitions').insert({
            flow_key: 'leave',
            version: 1,
            steps_json: JSON.stringify([
                { kind: 'supervisor_chain', maxDepth: 10 },
                { kind: 'role', roleKey: 'Accountant' },
                { kind: 'role', roleKey: 'Admin' }
            ]),
            is_active: true,
            created_at: knex.fn.now(),
            updated_at: knex.fn.now()
        });

        // Seed sick_leave flow
        await knex('approval_flow_definitions').insert({
            flow_key: 'sick_leave',
            version: 1,
            steps_json: JSON.stringify([
                { kind: 'supervisor_chain', maxDepth: 10 },
                { kind: 'role', roleKey: 'Accountant' },
                { kind: 'role', roleKey: 'Admin' }
            ]),
            is_active: true,
            created_at: knex.fn.now(),
            updated_at: knex.fn.now()
        });

        // Seed expense flow
        await knex('approval_flow_definitions').insert({
            flow_key: 'expense',
            version: 1,
            steps_json: JSON.stringify([
                { kind: 'supervisor_chain', maxDepth: 1 },
                { kind: 'role', roleKey: 'Accountant' }
            ]),
            is_active: true,
            created_at: knex.fn.now(),
            updated_at: knex.fn.now()
        });

        // Seed loan_advance flow
        await knex('approval_flow_definitions').insert({
            flow_key: 'loan_advance',
            version: 1,
            steps_json: JSON.stringify([
                { kind: 'supervisor_chain', maxDepth: 10 },
                { kind: 'role', roleKey: 'Accountant' },
                { kind: 'role', roleKey: 'Admin' }
            ]),
            is_active: true,
            created_at: knex.fn.now(),
            updated_at: knex.fn.now()
        });

        console.log('approval_flow_definitions table recreated with seed data');
    }

    // Get all active legacy definitions
    const legacyDefs = await knex('approval_flow_definitions')
        .where('is_active', true)
        .select('*');
    
    console.log(`Found ${legacyDefs.length} active legacy definitions to migrate`);
    
    const migrationReport = {
        total: legacyDefs.length,
        migrated: 0,
        skipped: 0,
        errors: []
    };
    
    for (const legacyDef of legacyDefs) {
        try {
            // Check if already migrated
            const existing = await knex('bpm_definitions')
                .where('flow_key', legacyDef.flow_key)
                .where('tenant_id', legacyDef.tenant_id || 'default')
                .first();
            
            if (existing) {
                console.log(`  Skipping ${legacyDef.flow_key} - already migrated`);
                migrationReport.skipped++;
                continue;
            }
            
            // Convert to BPM format
            const { graph, warnings } = convertLegacyToBpm(
                legacyDef.flow_key,
                legacyDef.steps_json
            );
            
            if (!graph) {
                console.log(`  Skipping ${legacyDef.flow_key} - conversion failed: ${warnings.join(', ')}`);
                migrationReport.errors.push({ flowKey: legacyDef.flow_key, error: warnings.join(', ') });
                continue;
            }
            
            const defId = randomUUID();
            const versionId = randomUUID();
            const tenantId = legacyDef.tenant_id || 'default';
            const now = new Date();
            
            // Create BPM definition
            await knex('bpm_definitions').insert({
                id: defId,
                tenant_id: tenantId,
                flow_key: legacyDef.flow_key,
                name: `${legacyDef.flow_key} Approval Flow`,
                description: `Migrated from legacy steps_json (v${legacyDef.version})`,
                graph_json: JSON.stringify(graph),
                metadata: JSON.stringify({
                    migratedFromLegacy: true,
                    legacyVersion: legacyDef.version,
                    legacyId: legacyDef.id,
                    migrationWarnings: warnings,
                    migratedAt: now.toISOString()
                }),
                is_template: false,
                created_by_user_id: legacyDef.published_by_user_id,
                created_at: now,
                updated_at: now
            });
            
            // Create published version
            await knex('bpm_definition_versions').insert({
                id: versionId,
                tenant_id: tenantId,
                definition_id: defId,
                version: 1,
                graph_json: JSON.stringify(graph),
                validation_result: JSON.stringify({ valid: true, errors: [], warnings }),
                status: 'PUBLISHED',
                is_active: true,
                published_by_user_id: legacyDef.published_by_user_id,
                published_at: now,
                created_at: now
            });
            
            console.log(`  Migrated ${legacyDef.flow_key} (${warnings.length} warnings)`);
            migrationReport.migrated++;
            
        } catch (error) {
            console.error(`  Error migrating ${legacyDef.flow_key}:`, error.message);
            migrationReport.errors.push({ flowKey: legacyDef.flow_key, error: error.message });
        }
    }
    
    console.log('\nMigration Report:');
    console.log(`  Total: ${migrationReport.total}`);
    console.log(`  Migrated: ${migrationReport.migrated}`);
    console.log(`  Skipped: ${migrationReport.skipped}`);
    console.log(`  Errors: ${migrationReport.errors.length}`);
    
    if (migrationReport.errors.length > 0) {
        console.log('\nErrors:');
        for (const err of migrationReport.errors) {
            console.log(`  - ${err.flowKey}: ${err.error}`);
        }
    }
};

export const down = async function (knex) {
    // Remove migrated BPM definitions (those with migratedFromLegacy metadata)
    const hasBpmDefs = await knex.schema.hasTable('bpm_definitions');
    if (!hasBpmDefs) {
        return;
    }
    
    // Get definitions with migration metadata
    const migratedDefs = await knex('bpm_definitions')
        .whereRaw("JSON_EXTRACT(metadata, '$.migratedFromLegacy') = true")
        .select('id');
    
    if (migratedDefs.length === 0) {
        console.log('No migrated definitions to rollback');
        return;
    }
    
    const defIds = migratedDefs.map(d => d.id);
    
    // Delete versions first (FK constraint)
    await knex('bpm_definition_versions')
        .whereIn('definition_id', defIds)
        .del();
    
    // Delete definitions
    await knex('bpm_definitions')
        .whereIn('id', defIds)
        .del();
    
    console.log(`Rolled back ${defIds.length} migrated BPM definitions`);
};
