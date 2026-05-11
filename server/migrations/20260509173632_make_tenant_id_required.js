/**
 * Migration: Make all tenant_id columns required (NOT NULL)
 *
 * This migration enforces strict tenant isolation at the database level.
 * Any code attempting to insert/update without tenant_id will fail immediately.
 *
 * Steps:
 *   1. Find the first tenant to use as default for existing NULL rows
 *   2. For each table with nullable tenant_id:
 *      - Update NULL values to the first tenant
 *      - Alter column to NOT NULL
 *   3. Update FK constraints from SET NULL to CASCADE
 */

function assertSafeIdentifier(name, label) {
  if (!/^[A-Za-z0-9_]+$/.test(name)) {
    throw new Error(`[tenant-required] Unsafe ${label}: ${name}`);
  }
}

async function findSetNullForeignKeys(knex, currentDb) {
  const result = await knex.raw(
    `
      SELECT 
        rc.TABLE_NAME AS tableName,
        rc.CONSTRAINT_NAME AS constraintName,
        kcu.COLUMN_NAME AS columnName,
        kcu.REFERENCED_TABLE_NAME AS refTable,
        kcu.REFERENCED_COLUMN_NAME AS refColumn
      FROM INFORMATION_SCHEMA.REFERENTIAL_CONSTRAINTS rc
      JOIN INFORMATION_SCHEMA.KEY_COLUMN_USAGE kcu
        ON rc.CONSTRAINT_SCHEMA = kcu.CONSTRAINT_SCHEMA
       AND rc.CONSTRAINT_NAME = kcu.CONSTRAINT_NAME
      WHERE rc.CONSTRAINT_SCHEMA = ?
        AND rc.DELETE_RULE = 'SET NULL'
        AND kcu.COLUMN_NAME = 'tenant_id'
    `,
    [currentDb]
  );
  const rows = Array.isArray(result?.[0]) ? result[0] : [];
  return rows.map((row) => ({
    table: row.tableName,
    constraint: row.constraintName,
    column: row.columnName,
    refTable: row.refTable,
    refColumn: row.refColumn,
  }));
}

export const up = async function up(knex) {
  // Get first tenant to use as default for NULL rows
  const firstTenant = await knex('tenants').select('id').orderBy('created_at', 'asc').first();
  if (!firstTenant?.id) {
    throw new Error('[tenant-required] No tenant found in tenants table. Cannot proceed.');
  }
  const defaultTenantId = firstTenant.id;
  console.log(`[tenant-required] Using default tenant_id: ${defaultTenantId}`);

  // Get current database name
  const dbResult = await knex.raw('SELECT DATABASE() AS db');
  const currentDb = dbResult?.[0]?.[0]?.db;
  if (!currentDb) {
    throw new Error('[tenant-required] Cannot resolve current database name');
  }
  assertSafeIdentifier(currentDb, 'database name');

  // Step 1: Find and drop all FK constraints with SET NULL on tenant_id
  // (MySQL requires this - cannot alter column to NOT NULL while FK has SET NULL)
  const setNullFKs = await findSetNullForeignKeys(knex, currentDb);
  console.log(`[tenant-required] Found ${setNullFKs.length} FK constraints with SET NULL on tenant_id`);

  for (const fk of setNullFKs) {
    assertSafeIdentifier(fk.table, 'table name');
    assertSafeIdentifier(fk.constraint, 'constraint name');
    try {
      await knex.raw(`ALTER TABLE \`${fk.table}\` DROP FOREIGN KEY \`${fk.constraint}\``);
      console.log(`[tenant-required] Dropped FK ${fk.constraint} on ${fk.table} (will recreate with CASCADE)`);
    } catch (err) {
      console.log(`[tenant-required] FK ${fk.constraint} drop skipped: ${err.message}`);
    }
  }

  // Step 2: Find all tables with nullable tenant_id column
  const tablesResult = await knex.raw(
    `
      SELECT c.TABLE_NAME
      FROM INFORMATION_SCHEMA.COLUMNS c
      INNER JOIN INFORMATION_SCHEMA.TABLES t
        ON t.TABLE_SCHEMA = c.TABLE_SCHEMA
       AND t.TABLE_NAME = c.TABLE_NAME
      WHERE c.TABLE_SCHEMA = ?
        AND c.COLUMN_NAME = 'tenant_id'
        AND c.IS_NULLABLE = 'YES'
        AND t.TABLE_TYPE = 'BASE TABLE'
      ORDER BY c.TABLE_NAME ASC
    `,
    [currentDb]
  );

  const tableRows = Array.isArray(tablesResult?.[0]) ? tablesResult[0] : [];
  let nullableTables = tableRows.map((row) => row?.TABLE_NAME).filter(Boolean);

  // Also explicitly check these tenant settings tables that may have inconsistent state
  // These tables use tenant_id as PK but may have been created with nullable tenant_id in older schemas
  const forcedCheckTables = [
    'tenant_mcp_settings',
    'tenant_ticket_settings',
    'system_settings',
    'tenant_ai_settings',
    'tenant_aliyun_balance_settings',
    'tenant_email_settings',
    'tenant_oss_settings',
  ];

  for (const table of forcedCheckTables) {
    if (nullableTables.includes(table)) continue;
    try {
      const colInfo = await knex.raw(
        `SELECT IS_NULLABLE, COLUMN_KEY FROM INFORMATION_SCHEMA.COLUMNS 
         WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND COLUMN_NAME = 'tenant_id'`,
        [currentDb, table]
      );
      const row = colInfo?.[0]?.[0];
      if (row) {
        console.log(`[tenant-required] ${table}.tenant_id: IS_NULLABLE=${row.IS_NULLABLE}, COLUMN_KEY=${row.COLUMN_KEY}`);
        if (row.IS_NULLABLE === 'YES') {
          nullableTables.push(table);
          console.log(`[tenant-required] Force-added ${table} to processing list`);
        }
      }
    } catch (err) {
      console.log(`[tenant-required] Could not check ${table}: ${err.message}`);
    }
  }

  if (nullableTables.length === 0) {
    console.log('[tenant-required] No tables with nullable tenant_id found.');
  } else {
    console.log(`[tenant-required] Found ${nullableTables.length} tables with nullable tenant_id`);

    let updatedTables = 0;
    let totalRowsUpdated = 0;

    for (const tableName of nullableTables) {
      assertSafeIdentifier(tableName, 'table name');

      // Update NULL tenant_id values to default tenant
      const updateResult = await knex.raw(
        `UPDATE \`${tableName}\` SET \`tenant_id\` = ? WHERE \`tenant_id\` IS NULL`,
        [defaultTenantId]
      );
      const rowsAffected = updateResult?.[0]?.affectedRows || 0;
      totalRowsUpdated += rowsAffected;

      // Alter column to NOT NULL
      await knex.raw(
        `ALTER TABLE \`${tableName}\` MODIFY \`tenant_id\` VARCHAR(36) NOT NULL`
      );

      updatedTables += 1;
      if (rowsAffected > 0) {
        console.log(`[tenant-required] ${tableName}: filled ${rowsAffected} NULL rows, altered to NOT NULL`);
      }
    }

    console.log(`[tenant-required] Complete: ${updatedTables} tables altered, ${totalRowsUpdated} rows updated`);
  }

  // Step 3: Recreate FK constraints with CASCADE
  for (const fk of setNullFKs) {
    assertSafeIdentifier(fk.refTable, 'ref table name');
    assertSafeIdentifier(fk.refColumn, 'ref column name');
    try {
      await knex.raw(
        `ALTER TABLE \`${fk.table}\` ADD CONSTRAINT \`${fk.constraint}\` ` +
        `FOREIGN KEY (\`${fk.column}\`) REFERENCES \`${fk.refTable}\` (\`${fk.refColumn}\`) ON DELETE CASCADE`
      );
      console.log(`[tenant-required] Created FK ${fk.constraint} on ${fk.table} with ON DELETE CASCADE`);
    } catch (err) {
      console.log(`[tenant-required] FK ${fk.constraint} create skipped: ${err.message}`);
    }
  }
};

async function findCascadeForeignKeys(knex, currentDb) {
  const result = await knex.raw(
    `
      SELECT 
        rc.TABLE_NAME AS tableName,
        rc.CONSTRAINT_NAME AS constraintName,
        kcu.COLUMN_NAME AS columnName,
        kcu.REFERENCED_TABLE_NAME AS refTable,
        kcu.REFERENCED_COLUMN_NAME AS refColumn
      FROM INFORMATION_SCHEMA.REFERENTIAL_CONSTRAINTS rc
      JOIN INFORMATION_SCHEMA.KEY_COLUMN_USAGE kcu
        ON rc.CONSTRAINT_SCHEMA = kcu.CONSTRAINT_SCHEMA
       AND rc.CONSTRAINT_NAME = kcu.CONSTRAINT_NAME
      WHERE rc.CONSTRAINT_SCHEMA = ?
        AND rc.DELETE_RULE = 'CASCADE'
        AND kcu.COLUMN_NAME = 'tenant_id'
        AND kcu.REFERENCED_TABLE_NAME = 'tenants'
    `,
    [currentDb]
  );
  const rows = Array.isArray(result?.[0]) ? result[0] : [];
  return rows.map((row) => ({
    table: row.tableName,
    constraint: row.constraintName,
    column: row.columnName,
    refTable: row.refTable,
    refColumn: row.refColumn,
  }));
}

export const down = async function down(knex) {
  // Get current database name
  const dbResult = await knex.raw('SELECT DATABASE() AS db');
  const currentDb = dbResult?.[0]?.[0]?.db;
  if (!currentDb) {
    throw new Error('[tenant-required] Cannot resolve current database name');
  }
  assertSafeIdentifier(currentDb, 'database name');

  // Step 1: Find and drop CASCADE FK constraints on tenant_id BEFORE altering columns
  const cascadeFKs = await findCascadeForeignKeys(knex, currentDb);
  console.log(`[tenant-required] Found ${cascadeFKs.length} CASCADE FK constraints on tenant_id`);

  for (const fk of cascadeFKs) {
    assertSafeIdentifier(fk.table, 'table name');
    assertSafeIdentifier(fk.constraint, 'constraint name');
    try {
      await knex.raw(`ALTER TABLE \`${fk.table}\` DROP FOREIGN KEY \`${fk.constraint}\``);
      console.log(`[tenant-required] Dropped FK ${fk.constraint} on ${fk.table}`);
    } catch (err) {
      console.log(`[tenant-required] FK ${fk.constraint} drop skipped: ${err.message}`);
    }
  }

  // Step 2: Find all tables with NOT NULL tenant_id column (to revert)
  const tablesResult = await knex.raw(
    `
      SELECT c.TABLE_NAME
      FROM INFORMATION_SCHEMA.COLUMNS c
      INNER JOIN INFORMATION_SCHEMA.TABLES t
        ON t.TABLE_SCHEMA = c.TABLE_SCHEMA
       AND t.TABLE_NAME = c.TABLE_NAME
      WHERE c.TABLE_SCHEMA = ?
        AND c.COLUMN_NAME = 'tenant_id'
        AND c.IS_NULLABLE = 'NO'
        AND t.TABLE_TYPE = 'BASE TABLE'
      ORDER BY c.TABLE_NAME ASC
    `,
    [currentDb]
  );

  const tableRows = Array.isArray(tablesResult?.[0]) ? tablesResult[0] : [];
  const notNullTables = tableRows.map((row) => row?.TABLE_NAME).filter(Boolean);

  if (notNullTables.length === 0) {
    console.log('[tenant-required] No tables with NOT NULL tenant_id found.');
  } else {
    console.log(`[tenant-required] Reverting ${notNullTables.length} tables to nullable tenant_id`);

    for (const tableName of notNullTables) {
      assertSafeIdentifier(tableName, 'table name');
      await knex.raw(
        `ALTER TABLE \`${tableName}\` MODIFY \`tenant_id\` VARCHAR(36) DEFAULT NULL`
      );
    }

    console.log(`[tenant-required] Rollback complete: ${notNullTables.length} tables reverted to nullable`);
  }

  // Step 3: Recreate FK constraints with SET NULL
  // Note: Only recreate the specific FKs that were originally SET NULL, not all CASCADE ones
  // These are the known FKs that were SET NULL before this migration
  const originalSetNullFKs = [
    { table: 'auth_refresh_tokens', constraint: 'fk_auth_refresh_tokens_tenant_id', column: 'tenant_id', refTable: 'tenants', refColumn: 'id' },
    { table: 'users', constraint: 'fk_users_tenant_id', column: 'tenant_id', refTable: 'tenants', refColumn: 'id' },
    { table: 'roadmap_meetings', constraint: 'roadmap_meetings_tenant_fk', column: 'tenant_id', refTable: 'tenants', refColumn: 'id' },
    { table: 'roadmap_knowledge_urls', constraint: 'roadmap_knowledge_urls_tenant_fk', column: 'tenant_id', refTable: 'tenants', refColumn: 'id' },
  ];

  for (const fk of originalSetNullFKs) {
    try {
      await knex.raw(
        `ALTER TABLE \`${fk.table}\` ADD CONSTRAINT \`${fk.constraint}\` ` +
        `FOREIGN KEY (\`${fk.column}\`) REFERENCES \`${fk.refTable}\` (\`${fk.refColumn}\`) ON DELETE SET NULL`
      );
      console.log(`[tenant-required] Created FK ${fk.constraint} on ${fk.table} with ON DELETE SET NULL`);
    } catch (err) {
      console.log(`[tenant-required] FK ${fk.constraint} create skipped: ${err.message}`);
    }
  }
};
