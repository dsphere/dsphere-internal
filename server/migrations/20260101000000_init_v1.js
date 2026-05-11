import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/**
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
export async function up(knex) {
  const sqlFilePath = path.join(__dirname, '../database-schema-versions/init_v1.sql');
  const sql = fs.readFileSync(sqlFilePath, 'utf8');
  
  // Execute the entire SQL dump as a single raw command.
  // Requires 'multipleStatements: true' in knex connection config.
  await knex.raw(sql);
}

/**
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
export async function down(knex) {
  const [tables] = await knex.raw('SHOW TABLES');
  const tableNames = tables.map(t => Object.values(t)[0]);
  
  await knex.raw('SET FOREIGN_KEY_CHECKS = 0');
  
  for (const tableName of tableNames) {
    if (tableName !== 'knex_migrations' && tableName !== 'knex_migrations_lock') {
        await knex.schema.dropTableIfExists(tableName);
    }
  }
  
  await knex.raw('SET FOREIGN_KEY_CHECKS = 1');
}

export const config = { transaction: false };
