/**
 * Migrate roadmap feature records into product requirements.
 * - Adds product_requirements.roadmap_id
 * - Backfills legacy roadmap_features rows into product_requirements
 * - Drops roadmap_features table
 */
export async function up(knex) {
    const hasRoadmapId = await knex.schema.hasColumn('product_requirements', 'roadmap_id');
    if (!hasRoadmapId) {
        await knex.schema.alterTable('product_requirements', function (table) {
            table.string('roadmap_id', 36).nullable();
            table.index('roadmap_id', 'product_requirements_roadmap_id_index');
        });
    }

    const hasLegacyFeatures = await knex.schema.hasTable('roadmap_features');
    if (hasLegacyFeatures) {
        await knex.raw(`
            INSERT INTO product_requirements (
                id,
                title,
                description,
                priority,
                status,
                source,
                expected_delivery_date,
                roadmap_id,
                created_by,
                updated_by,
                created_at,
                updated_at
            )
            SELECT
                rf.id,
                rf.name,
                rf.description,
                COALESCE(rf.priority, 'Medium'),
                CASE
                    WHEN rf.status = 'Completed' THEN 'Completed'
                    WHEN rf.status = 'Cancelled' THEN 'Cancelled'
                    WHEN rf.status = 'In Progress' THEN 'In Progress'
                    ELSE 'Pending'
                END,
                'Internal',
                rf.target_date,
                rf.roadmap_id,
                CAST(rf.assignee_id AS CHAR),
                CAST(rf.assignee_id AS CHAR),
                COALESCE(rf.created_at, NOW()),
                COALESCE(rf.updated_at, NOW())
            FROM roadmap_features rf
            WHERE NOT EXISTS (
                SELECT 1 FROM product_requirements pr WHERE pr.id = rf.id
            )
        `);

        await knex.schema.dropTable('roadmap_features');
    }
}

export async function down(knex) {
    const hasLegacyFeatures = await knex.schema.hasTable('roadmap_features');
    if (!hasLegacyFeatures) {
        await knex.schema.createTable('roadmap_features', function (table) {
            table.string('id', 36).primary();
            table.string('roadmap_id', 36).notNullable().references('id').inTable('product_roadmaps').onDelete('CASCADE');
            table.string('name', 255).notNullable();
            table.text('description');
            table.enum('status', ['Planned', 'In Progress', 'Completed', 'Delayed', 'Cancelled']).defaultTo('Planned');
            table.enum('priority', ['Low', 'Medium', 'High', 'Critical']).defaultTo('Medium');
            table.date('target_date');
            table.integer('assignee_id').references('id').inTable('users');
            table.timestamp('created_at').defaultTo(knex.fn.now());
            table.timestamp('updated_at').defaultTo(knex.fn.now());
            table.index('roadmap_id');
            table.index('assignee_id');
        });
    }

    await knex.raw(`
        INSERT INTO roadmap_features (
            id,
            roadmap_id,
            name,
            description,
            status,
            priority,
            target_date,
            assignee_id,
            created_at,
            updated_at
        )
        SELECT
            pr.id,
            pr.roadmap_id,
            pr.title,
            pr.description,
            CASE
                WHEN pr.status = 'Completed' THEN 'Completed'
                WHEN pr.status = 'Cancelled' THEN 'Cancelled'
                WHEN pr.status = 'In Progress' THEN 'In Progress'
                ELSE 'Planned'
            END,
            COALESCE(pr.priority, 'Medium'),
            pr.expected_delivery_date,
            CAST(pr.updated_by AS UNSIGNED),
            COALESCE(pr.created_at, NOW()),
            COALESCE(pr.updated_at, NOW())
        FROM product_requirements pr
        WHERE pr.roadmap_id IS NOT NULL
          AND NOT EXISTS (
            SELECT 1 FROM roadmap_features rf WHERE rf.id = pr.id
          )
    `);

    const hasRoadmapId = await knex.schema.hasColumn('product_requirements', 'roadmap_id');
    if (hasRoadmapId) {
        await knex.schema.alterTable('product_requirements', function (table) {
            table.dropIndex(['roadmap_id'], 'product_requirements_roadmap_id_index');
            table.dropColumn('roadmap_id');
        });
    }
}
