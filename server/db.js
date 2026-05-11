import './bootstrapEnv.js';
import mysql from 'mysql2/promise.js';

const cleanEnv = (value, { trim = true } = {}) => {
  if (typeof value !== 'string') return value;
  const noCr = value.replace(/\r/g, '');
  return trim ? noCr.trim() : noCr;
};

// Create a connection pool
const pool = mysql.createPool({
  host: cleanEnv(process.env.DB_HOST) || 'localhost',
  port: Number(cleanEnv(process.env.DB_PORT)) || 3306,
  user: cleanEnv(process.env.DB_USER) || 'root',
  password: cleanEnv(process.env.DB_PASSWORD, { trim: false }) || 'your_db_password',
  database: cleanEnv(process.env.DB_NAME) || 'dsphere_internal',
  charset: 'utf8mb4',
  timezone: '+08:00',
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0
});

export default pool;
