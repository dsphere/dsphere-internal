/**
 * Add tenant_id to the users table and relax the global email unique constraint
 * to allow the same email to exist in multiple tenants (one users row per
 * tenant membership). During transition tenant_id is nullable; Phase 8 will
 * populate it for all existing rows and make it NOT NULL.
 *
 * MySQL allows NULL values in composite unique keys — NULLs are not considered
 * equal, so existing rows (all NULL tenant_id) remain safe during migration.
 *
 * FK compatibility: `users` often keeps table default collation utf8mb4_unicode_ci
 * while `tenants.id` may use the server default (e.g. utf8mb4_0900_ai_ci) when
 * created via Knex. A plain `string('tenant_id')` on ALTER inherits `users` and
 * fails FK. We match `tenants.id` collation from information_schema.
 */

const FK_USERS_TENANT = 'fk_users_tenant_id';
const IDX_USERS_TENANT = 'idx_users_tenant_id';

async function tenantsIdCollation(knex) {
    const [rows] = await knex.raw(
        `SELECT COLLATION_NAME AS collation_name
         FROM information_schema.COLUMNS
         WHERE TABLE_SCHEMA = DATABASE()
           AND TABLE_NAME = 'tenants'
           AND COLUMN_NAME = 'id'
         LIMIT 1`
    );
    const c = rows?.[0]?.collation_name;
    if (c && /^utf8mb4_[a-zA-Z0-9_]+$/.test(c)) {
        return c;
    }
    return 'utf8mb4_unicode_ci';
}

async function hasForeignKey(knex, tableName, constraintName) {
    const [r] = await knex.raw(
        `SELECT 1 AS ok
         FROM information_schema.TABLE_CONSTRAINTS
         WHERE TABLE_SCHEMA = DATABASE()
           AND TABLE_NAME = ?
           AND CONSTRAINT_NAME = ?
           AND CONSTRAINT_TYPE = 'FOREIGN KEY'
         LIMIT 1`,
        [tableName, constraintName]
    );
    return Boolean(r?.length);
}

async function hasIndex(knex, tableName, indexName) {
    const [r] = await knex.raw(
        `SELECT 1 AS ok
         FROM information_schema.STATISTICS
         WHERE TABLE_SCHEMA = DATABASE()
           AND TABLE_NAME = ?
           AND INDEX_NAME = ?
         LIMIT 1`,
        [tableName, indexName]
    );
    return Boolean(r?.length);
}

export const up = async function up(knex) {
    const collation = await tenantsIdCollation(knex);
    const tenantIdType = `varchar(36) COLLATE ${collation}`;

    const hasTenantId = await knex.schema.hasColumn('users', 'tenant_id');
    const fkOk = await hasForeignKey(knex, 'users', FK_USERS_TENANT);

    if (!hasTenantId) {
        await knex.schema.alterTable('users', (table) => {
            table.specificType('tenant_id', tenantIdType).nullable().after('id');
            table.index(['tenant_id'], IDX_USERS_TENANT);
            table
                .foreign('tenant_id', FK_USERS_TENANT)
                .references('id')
                .inTable('tenants')
                .onDelete('SET NULL');
        });
    } else if (!fkOk) {
        await knex.raw(
            `ALTER TABLE \`users\` MODIFY COLUMN \`tenant_id\` ${tenantIdType} NULL`
        );
        if (!(await hasIndex(knex, 'users', IDX_USERS_TENANT))) {
            await knex.raw(
                `ALTER TABLE \`users\` ADD INDEX \`${IDX_USERS_TENANT}\` (\`tenant_id\`)`
            );
        }
        await knex.raw(
            `ALTER TABLE \`users\` ADD CONSTRAINT \`${FK_USERS_TENANT}\` FOREIGN KEY (\`tenant_id\`) REFERENCES \`tenants\` (\`id\`) ON DELETE SET NULL`
        );
    }

    // Replace global UNIQUE(email) with composite UNIQUE(email, tenant_id)
    // so that the same email can be a member of multiple tenants.
    const hasOldUnique = await knex.raw(
        `SELECT COUNT(*) AS cnt FROM information_schema.TABLE_CONSTRAINTS
         WHERE TABLE_SCHEMA = DATABASE()
           AND TABLE_NAME = 'users'
           AND CONSTRAINT_NAME = 'email'
           AND CONSTRAINT_TYPE = 'UNIQUE'`
    );
    const oldUniqueExists = Number(hasOldUnique[0][0]?.cnt ?? 0) > 0;

    if (oldUniqueExists) {
        await knex.raw('ALTER TABLE `users` DROP INDEX `email`');
    }

    const hasNewUnique = await knex.raw(
        `SELECT COUNT(*) AS cnt FROM information_schema.TABLE_CONSTRAINTS
         WHERE TABLE_SCHEMA = DATABASE()
           AND TABLE_NAME = 'users'
           AND CONSTRAINT_NAME = 'uq_users_email_tenant'
           AND CONSTRAINT_TYPE = 'UNIQUE'`
    );
    const newUniqueExists = Number(hasNewUnique[0][0]?.cnt ?? 0) > 0;

    if (!newUniqueExists) {
        await knex.raw('ALTER TABLE `users` ADD UNIQUE KEY `uq_users_email_tenant` (`email`, `tenant_id`)');
    }
};

export const down = async function down(knex) {
    // Restore global unique email and remove tenant_id
    await knex
        .raw(
            `SELECT COUNT(*) AS cnt FROM information_schema.TABLE_CONSTRAINTS
         WHERE TABLE_SCHEMA = DATABASE()
           AND TABLE_NAME = 'users'
           AND CONSTRAINT_NAME = 'uq_users_email_tenant'
           AND CONSTRAINT_TYPE = 'UNIQUE'`
        )
        .then(([rows]) => {
            if (Number(rows[0]?.cnt ?? 0) > 0) {
                return knex.raw('ALTER TABLE `users` DROP INDEX `uq_users_email_tenant`');
            }
        });

    const hasEmail = await knex.raw(
        `SELECT COUNT(*) AS cnt FROM information_schema.TABLE_CONSTRAINTS
         WHERE TABLE_SCHEMA = DATABASE()
           AND TABLE_NAME = 'users'
           AND CONSTRAINT_NAME = 'email'
           AND CONSTRAINT_TYPE = 'UNIQUE'`
    );
    if (Number(hasEmail[0][0]?.cnt ?? 0) === 0) {
        await knex.raw('ALTER TABLE `users` ADD UNIQUE KEY `email` (`email`)');
    }

    const hasTenantId = await knex.schema.hasColumn('users', 'tenant_id');
    if (!hasTenantId) {
        return;
    }

    if (await hasForeignKey(knex, 'users', FK_USERS_TENANT)) {
        await knex.schema.alterTable('users', (table) => {
            table.dropForeign(['tenant_id'], FK_USERS_TENANT);
        });
    }
    if (await hasIndex(knex, 'users', IDX_USERS_TENANT)) {
        await knex.schema.alterTable('users', (table) => {
            table.dropIndex(['tenant_id'], IDX_USERS_TENANT);
        });
    }
    await knex.schema.alterTable('users', (table) => {
        table.dropColumn('tenant_id');
    });
};
