import pool, {
    hasLaborContractFileUrlColumn,
    hasLaborContractReminderDaysColumn
} from './hrm.repository.shared.js';
import { tenantWhere } from '../../utils/tenantScope.js';

export const listEmployeeLaborContractsByUserIds = async (userIds = [], tenantId = null) => {
    const normalized = Array.from(new Set(
        (Array.isArray(userIds) ? userIds : [])
            .map((value) => Number(value))
            .filter((value) => Number.isFinite(value) && value > 0)
    ));
    if (normalized.length === 0) return [];
    const placeholders = normalized.map(() => '?').join(', ');
    const hasFileUrlColumn = await hasLaborContractFileUrlColumn();
    const hasReminderDaysColumn = await hasLaborContractReminderDaysColumn();
    const contractFileUrlSelect = hasFileUrlColumn
        ? 'c.contract_file_url'
        : 'NULL AS contract_file_url';
    const reminderDaysSelect = hasReminderDaysColumn
        ? 'c.expiration_reminder_days'
        : 'NULL AS expiration_reminder_days';
    const { whereClause, params: twParams } = tenantWhere(tenantId, 'c');
    const [rows] = await pool.query(
        `SELECT c.id,
                c.user_id,
                c.signed_date,
                c.start_date,
                c.end_date,
                ${reminderDaysSelect},
                c.description,
                ${contractFileUrlSelect},
                c.created_at,
                c.updated_at
         FROM employee_labor_contracts c
         WHERE c.user_id IN (${placeholders})
           AND (${whereClause})
         ORDER BY c.signed_date DESC, c.start_date DESC, c.created_at DESC`,
        [...normalized, ...twParams]
    );
    return rows;
};

export const replaceEmployeeLaborContracts = async (userId, contracts = [], tenantId = null) => {
    const normalizedUserId = Number(userId);
    if (!Number.isFinite(normalizedUserId) || normalizedUserId <= 0) return;
    const { whereClause, params: twParams } = tenantWhere(tenantId);
    await pool.query(
        `DELETE FROM employee_labor_contracts WHERE user_id = ? AND (${whereClause})`,
        [normalizedUserId, ...twParams]
    );
    if (!Array.isArray(contracts) || contracts.length === 0) return;
    const hasFileUrlColumn = await hasLaborContractFileUrlColumn();
    const hasReminderDaysColumn = await hasLaborContractReminderDaysColumn();
    const insertColumns = ['id', 'user_id', 'signed_date', 'start_date', 'end_date'];
    if (hasReminderDaysColumn) {
        insertColumns.push('expiration_reminder_days');
    }
    insertColumns.push('description');
    if (hasFileUrlColumn) {
        insertColumns.push('contract_file_url');
    }
    insertColumns.push('created_at', 'updated_at');
    const insertPlaceholders = insertColumns.map((column) => (
        column === 'created_at' || column === 'updated_at' ? 'NOW()' : '?'
    ));
    const insertSql = `INSERT INTO employee_labor_contracts
        (${insertColumns.join(', ')})
        VALUES (${insertPlaceholders.join(', ')})`;
    for (const contract of contracts) {
        const params = [
            contract.id,
            normalizedUserId,
            contract.signedDate || null,
            contract.startDate || null,
            contract.endDate || null
        ];
        if (hasReminderDaysColumn) {
            params.push(contract.expirationReminderDays ?? null);
        }
        params.push(contract.description || null);
        if (hasFileUrlColumn) {
            params.push(contract.contractFileUrl || null);
        }
        await pool.query(insertSql, params);
    }
};
