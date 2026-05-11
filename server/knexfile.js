import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const cleanEnv = (value, { trim = true } = {}) => {
  if (typeof value !== 'string') return value;
  const noCr = value.replace(/\r/g, '');
  return trim ? noCr.trim() : noCr;
};

const baseEnvFile = process.env.NODE_ENV === 'test' ? '.env.test' : '.env';
dotenv.config({ path: path.join(__dirname, baseEnvFile) });
// Local overrides (optional): not committed; lets devs use `.env.local` without a `.env` file.
// if (process.env.NODE_ENV !== 'test') {
//   dotenv.config({ path: path.join(__dirname, '.env.local'), override: true });
// }

export default {
  test: {
    client: 'mysql2',
    connection: {
      host: cleanEnv(process.env.DB_HOST) || 'localhost',
      port: Number(cleanEnv(process.env.DB_PORT)) || 3307,
      user: cleanEnv(process.env.DB_USER) || 'test_user',
      password: cleanEnv(process.env.DB_PASSWORD, { trim: false }) || 'your_test_password',
      database: cleanEnv(process.env.DB_NAME) || 'dsphere_test',
      charset: 'utf8mb4',
      timezone: '+08:00',
      multipleStatements: true
    },
    migrations: {
      directory: path.join(__dirname, 'migrations'),
      tableName: 'knex_migrations'
    }
  },
  development: {
    client: 'mysql2',
    connection: {
      host: cleanEnv(process.env.DB_HOST) || 'localhost',
      port: Number(cleanEnv(process.env.DB_PORT)) || 3306,
      user: cleanEnv(process.env.DB_USER) || 'root',
      password: cleanEnv(process.env.DB_PASSWORD, { trim: false }) || 'your_db_password',
      database: cleanEnv(process.env.DB_NAME) || 'dsphere_internal',
      charset: 'utf8mb4',
      timezone: '+08:00',
      multipleStatements: true
    },
    migrations: {
      directory: path.join(__dirname, 'migrations'),
      tableName: 'knex_migrations'
    }
  },

  production: {
    client: 'mysql2',
    connection: {
      host: cleanEnv(process.env.DB_HOST),
      port: Number(cleanEnv(process.env.DB_PORT)) || 3306,
      user: cleanEnv(process.env.DB_USER),
      password: cleanEnv(process.env.DB_PASSWORD, { trim: false }),
      database: cleanEnv(process.env.DB_NAME),
      charset: 'utf8mb4',
      timezone: '+08:00',
      multipleStatements: true
    },
    migrations: {
      directory: './migrations',
      tableName: 'knex_migrations'
    }
  }
};
