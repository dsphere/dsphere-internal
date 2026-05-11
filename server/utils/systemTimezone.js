/**
 * System Timezone Configuration
 *
 * Three-phase initialization:
 * 1. Import phase: Use hardcoded default Asia/Shanghai for DB connection pool
 * 2. Bootstrap phase: Read from operation_platform_config after DB is ready
 * 3. Runtime phase: Support dynamic update via admin API
 */

import pool from '../db.js';

export const DEFAULT_TIMEZONE = 'Asia/Shanghai';
export const DEFAULT_TIMEZONE_OFFSET = '+08:00';

const KEY_NAME = 'system_timezone';

let _currentTimezone = DEFAULT_TIMEZONE;
let _bootstrapped = false;
let _updateInProgress = false;

/**
 * IANA 时区映射到 MySQL time_zone 格式
 * 常用时区，避免引入复杂的时区库
 */
const IANA_TO_OFFSET = {
  'Asia/Shanghai': '+08:00',
  'Asia/Tokyo': '+09:00',
  'Asia/Singapore': '+08:00',
  'Asia/Hong_Kong': '+08:00',
  'Asia/Seoul': '+09:00',
  'America/New_York': '-05:00',
  'America/Los_Angeles': '-08:00',
  'America/Chicago': '-06:00',
  'America/Denver': '-07:00',
  'Europe/London': '+00:00',
  'Europe/Paris': '+01:00',
  'Europe/Berlin': '+01:00',
  'UTC': '+00:00',
};

/**
 * Convert IANA timezone to MySQL offset format
 * @param {string} ianaTz - IANA timezone identifier
 * @returns {string} MySQL offset e.g. '+08:00'
 */
export function ianaToOffset(ianaTz) {
  if (!IANA_TO_OFFSET[ianaTz]) {
    console.warn(`[systemTimezone] Unsupported timezone: ${ianaTz}, using default ${DEFAULT_TIMEZONE_OFFSET}`);
  }
  return IANA_TO_OFFSET[ianaTz] || DEFAULT_TIMEZONE_OFFSET;
}

/**
 * Get current system timezone (IANA format)
 * @returns {string} IANA timezone identifier
 */
export function getSystemTimezone() {
  return _currentTimezone;
}

/**
 * Get current system timezone offset for MySQL
 * @returns {string} MySQL offset e.g. '+08:00'
 */
export function getSystemTimezoneOffset() {
  return ianaToOffset(_currentTimezone);
}

/**
 * Read timezone from database
 * @returns {Promise<string>} IANA timezone
 */
async function readTimezoneFromDB() {
  try {
    const [rows] = await pool.execute(
      `SELECT value FROM operation_platform_config WHERE key_name = ?`,
      [KEY_NAME]
    );
    if (rows && rows.length > 0) {
      return rows[0].value;
    }
    return null;
  } catch (err) {
    console.warn('[systemTimezone] Failed to read timezone from DB, using default:', err.message);
    return null;
  }
}

/**
 * Update timezone in database
 * @param {string} timezone - IANA timezone identifier
 */
async function saveTimezoneToDB(timezone) {
  const [result] = await pool.execute(
    `UPDATE operation_platform_config SET value = ? WHERE key_name = ?`,
    [timezone, KEY_NAME]
  );

  if (result.affectedRows === 0) {
    throw new Error('Timezone configuration not found in database');
  }

  return result;
}

/**
 * Update MySQL connection pool timezone
 * Note: We don't use SET GLOBAL as it requires SUPER privilege
 * New connections will use pool config timezone; existing sessions are updated here
 * @param {string} offset - MySQL timezone offset e.g. '+08:00'
 */
async function updateConnectionPoolTimezone(offset) {
  try {
    // Update only current session timezone (works without SUPER privilege)
    await pool.query('SET time_zone = ?', [offset]);
    console.log(`[systemTimezone] Updated current session timezone to ${offset}`);
  } catch (err) {
    console.warn('[systemTimezone] Failed to update connection pool timezone:', err.message);
  }
}

/**
 * Phase 2: Bootstrap timezone from database after DB is ready
 * Call this after server init but before cron jobs start
 */
export async function bootstrapSystemTimezone() {
  if (_bootstrapped) return;

  // Set flag immediately to prevent concurrent bootstrap
  _bootstrapped = true;

  try {
    const tz = await readTimezoneFromDB();
    if (tz && tz !== _currentTimezone) {
      console.log(`[systemTimezone] Setting timezone from DB: ${tz}`);
      _currentTimezone = tz;
      await updateConnectionPoolTimezone(ianaToOffset(tz));
    } else {
      console.log(`[systemTimezone] Using default timezone: ${_currentTimezone}`);
    }
  } catch (err) {
    console.error('[systemTimezone] Bootstrap failed, keeping default:', err.message);
    _bootstrapped = false;  // Allow retry
    throw err;
  }
}

/**
 * Phase 3: Runtime timezone update (called from admin API)
 * Updates DB, in-memory cache, connection pool, and returns new timezone
 * @param {string} timezone - IANA timezone identifier
 * @returns {Promise<string>} The updated timezone
 */
export async function updateSystemTimezone(timezone) {
  if (!Object.keys(IANA_TO_OFFSET).includes(timezone)) {
    throw new Error(`Unsupported timezone: ${timezone}`);
  }

  if (_updateInProgress) {
    throw new Error('Timezone update already in progress');
  }

  _updateInProgress = true;
  try {
    await saveTimezoneToDB(timezone);
    _currentTimezone = timezone;
    await updateConnectionPoolTimezone(ianaToOffset(timezone));
    console.log(`[systemTimezone] Updated system timezone to: ${timezone}`);
    return timezone;
  } catch (err) {
    console.error(`[systemTimezone] Failed to update timezone to ${timezone}:`, err.message);
    throw err;
  } finally {
    _updateInProgress = false;
  }
}

/**
 * Check if an update is currently in progress (for testing/debug)
 * @returns {boolean}
 */
export function isUpdateInProgress() {
  return _updateInProgress;
}

/**
 * Reset bootstrap state (for testing only)
 */
export function resetBootstrapState() {
  _bootstrapped = false;
  _currentTimezone = DEFAULT_TIMEZONE;
}

/**
 * Get list of supported timezones
 * @returns {Array<{ value: string; label: string; offset: string }>}
 */
export function getSupportedTimezones() {
  return Object.entries(IANA_TO_OFFSET).map(([value, offset]) => {
    // Convert IANA to user-friendly label
    const labelMap = {
      'Asia/Shanghai': '中国标准时间',
      'Asia/Tokyo': '日本标准时间',
      'Asia/Singapore': '新加坡时间',
      'Asia/Hong_Kong': '香港时间',
      'Asia/Seoul': '韩国标准时间',
      'America/New_York': '美国东部时间',
      'America/Los_Angeles': '美国太平洋时间',
      'America/Chicago': '美国中部时间',
      'America/Denver': '美国山地时间',
      'Europe/London': '伦敦时间',
      'Europe/Paris': '巴黎时间',
      'Europe/Berlin': '柏林时间',
      'UTC': '协调世界时',
    };
    return {
      value,
      label: labelMap[value] || value,
      offset,
    };
  });
}
