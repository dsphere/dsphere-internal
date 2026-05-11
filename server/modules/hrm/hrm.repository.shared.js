import pool from '../../db.js';

let laborContractFileUrlColumnExistsCache = null;
let laborContractReminderDaysColumnExistsCache = null;

export const paginate = (page = 1, limit = 20) => {
    const safePage = Math.max(Number(page) || 1, 1);
    const safeLimit = Math.min(Math.max(Number(limit) || 20, 1), 100);
    return {
        page: safePage,
        limit: safeLimit,
        offset: (safePage - 1) * safeLimit
    };
};

export const hasLaborContractFileUrlColumn = async () => {
    if (typeof laborContractFileUrlColumnExistsCache === 'boolean') {
        return laborContractFileUrlColumnExistsCache;
    }
    const [rows] = await pool.query(
        `SELECT 1 AS present
         FROM information_schema.COLUMNS
         WHERE TABLE_SCHEMA = DATABASE()
           AND TABLE_NAME = 'employee_labor_contracts'
           AND COLUMN_NAME = 'contract_file_url'
         LIMIT 1`
    );
    laborContractFileUrlColumnExistsCache = Array.isArray(rows) && rows.length > 0;
    return laborContractFileUrlColumnExistsCache;
};

export const hasLaborContractReminderDaysColumn = async () => {
    if (typeof laborContractReminderDaysColumnExistsCache === 'boolean') {
        return laborContractReminderDaysColumnExistsCache;
    }
    const [rows] = await pool.query(
        `SELECT 1 AS present
         FROM information_schema.COLUMNS
         WHERE TABLE_SCHEMA = DATABASE()
           AND TABLE_NAME = 'employee_labor_contracts'
           AND COLUMN_NAME = 'expiration_reminder_days'
         LIMIT 1`
    );
    laborContractReminderDaysColumnExistsCache = Array.isArray(rows) && rows.length > 0;
    return laborContractReminderDaysColumnExistsCache;
};

export default pool;
